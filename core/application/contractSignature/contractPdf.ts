import { deflateSync, inflateSync } from "zlib";
import type { DocumentModel } from "../documents/documentTypes";
import { GAP } from "../documents/documentTypes";
import {
  ContractSummary,
  formatDateTimeBR,
} from "./contractSignature";

/**
 * Gerador mínimo de PDF do contrato assinado (sem dependência nova).
 * Texto em Helvetica/WinAnsi (acentos do português), páginas A4 e a
 * assinatura PNG embutida como imagem RGB no fechamento.
 */

interface PdfLine {
  text: string;
  size: number;
  bold?: boolean;
  align?: "left" | "center";
  gapBefore?: number;
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = text.split(GAP).join("____________________").replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length > maxChars) {
      if (current) lines.push(current);
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      current = "";
      continue;
    }
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function documentLines(document: DocumentModel): PdfLine[] {
  const lines: PdfLine[] = [];
  const push = (
    text: string,
    size = 10.5,
    options: Partial<PdfLine> = {}
  ) => {
    const max = size >= 15 ? 52 : size >= 12 ? 68 : 92;
    for (const part of wrapText(text, max)) {
      lines.push({ text: part, size, ...options });
    }
  };

  if (document.subtitle) push(document.subtitle, 10, { align: "center", bold: true });
  push(document.title.toUpperCase(), 15, { align: "center", bold: true, gapBefore: 8 });
  push(`Aluno(a): ${document.studentName}`, 10.5, { align: "center", gapBefore: 6 });

  for (const section of document.sections) {
    if (section.heading) {
      push(section.heading.toUpperCase(), 11, { bold: true, gapBefore: 14 });
    }
    for (const paragraph of section.paragraphs ?? []) {
      push(paragraph, 10.5, { gapBefore: 5 });
    }
    for (const item of section.items ?? []) {
      push(`- ${item}`, 10.5, { gapBefore: 3 });
    }
    for (const field of section.fields ?? []) {
      push(`${field.label}: ${field.value}`, 10.5, { gapBefore: 3 });
    }
    if (section.table) {
      push(section.table.headers.join(" | "), 9, { bold: true, gapBefore: 7 });
      for (const row of section.table.rows) {
        push(row.join(" | "), 9, { gapBefore: 2 });
      }
      if (section.table.total) {
        push(
          `${section.table.total.label}: ${section.table.total.value}`,
          9.5,
          { bold: true, gapBefore: 4 }
        );
      }
    }
  }

  push(document.placeAndDate, 10.5, { align: "center", gapBefore: 18 });
  if (document.footerNote) push(document.footerNote, 8.5, { gapBefore: 10 });
  return lines;
}

interface DecodedPng {
  width: number;
  height: number;
  rgb: Buffer;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Decodifica PNG 8-bit não entrelaçado (cinza/RGB/RGBA/paleta simples). */
export function decodePngToRgb(png: Buffer): DecodedPng {
  if (png.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("PNG inválido.");
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const bitDepth = png[24];
  const colorType = png[25];
  const interlace = png[28];
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error("Formato de assinatura não suportado.");
  }
  const channels =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : 0;
  if (!channels) throw new Error("Formato de assinatura não suportado.");

  const idat: Buffer[] = [];
  let offset = 8;
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IDAT") idat.push(Buffer.from(data));
    if (type === "IEND") break;
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length < (stride + 1) * height) throw new Error("PNG incompleto.");

  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const value = raw[rowStart + x];
      const left = x >= channels ? pixels[y * stride + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft =
        y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels] : 0;
      let reconstructed: number;
      switch (filter) {
        case 0:
          reconstructed = value;
          break;
        case 1:
          reconstructed = value + left;
          break;
        case 2:
          reconstructed = value + up;
          break;
        case 3:
          reconstructed = value + Math.floor((left + up) / 2);
          break;
        case 4:
          reconstructed = value + paeth(left, up, upLeft);
          break;
        default:
          throw new Error("Filtro PNG não suportado.");
      }
      pixels[y * stride + x] = reconstructed & 0xff;
    }
  }

  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const src = i * channels;
    const dst = i * 3;
    if (channels === 4) {
      const alpha = pixels[src + 3] / 255;
      rgb[dst] = Math.round(pixels[src] * alpha + 255 * (1 - alpha));
      rgb[dst + 1] = Math.round(pixels[src + 1] * alpha + 255 * (1 - alpha));
      rgb[dst + 2] = Math.round(pixels[src + 2] * alpha + 255 * (1 - alpha));
    } else if (channels === 3) {
      rgb[dst] = pixels[src];
      rgb[dst + 1] = pixels[src + 1];
      rgb[dst + 2] = pixels[src + 2];
    } else if (channels === 2) {
      const alpha = pixels[src + 1] / 255;
      const gray = Math.round(pixels[src] * alpha + 255 * (1 - alpha));
      rgb[dst] = gray;
      rgb[dst + 1] = gray;
      rgb[dst + 2] = gray;
    } else {
      rgb[dst] = pixels[src];
      rgb[dst + 1] = pixels[src];
      rgb[dst + 2] = pixels[src];
    }
  }
  return { width, height, rgb };
}

function pdfEscape(text: string): Buffer {
  const normalized = text
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/•/g, "-")
    .replace(/…/g, "...");
  const bytes: number[] = [];
  for (const char of normalized) {
    const code = char.codePointAt(0) ?? 63;
    if (char === "\\" || char === "(" || char === ")") bytes.push(92);
    bytes.push(code <= 255 ? code : 63);
  }
  return Buffer.from(bytes);
}

export function buildSignedContractPdf(input: {
  document: DocumentModel;
  summary: ContractSummary;
  signerName: string;
  signedAt: string;
  version: number;
  contractHash: string;
  signaturePng: Buffer;
}): Buffer {
  const lines = documentLines(input.document);
  lines.push(
    { text: "ASSINATURA ELETRÔNICA DO RESPONSÁVEL", size: 12, bold: true, gapBefore: 22 },
    { text: `Nome: ${input.signerName}`, size: 10.5, gapBefore: 8 },
    { text: `Data e hora: ${formatDateTimeBR(input.signedAt)} (America/Fortaleza)`, size: 10.5, gapBefore: 3 },
    { text: `Versão do contrato: ${input.version}`, size: 10.5, gapBefore: 3 },
    { text: `Hash do contrato: ${input.contractHash}`, size: 8.5, gapBefore: 3 },
    { text: "Resumo aceito", size: 11, bold: true, gapBefore: 12 },
    { text: `Valor: ${input.summary.amountLabel}`, size: 10.5, gapBefore: 4 },
    { text: `Vencimento: dia ${input.summary.paymentDay} de cada mês`, size: 10.5, gapBefore: 2 },
    { text: `Duração: ${input.summary.durationLabel}`, size: 10.5, gapBefore: 2 },
    ...wrapText(`Cancelamento: ${input.summary.cancellationRule}`, 92).map(
      (text) => ({ text, size: 10.5, gapBefore: 2 }) as PdfLine
    ),
    { text: "Assinatura desenhada pelo responsável:", size: 10.5, gapBefore: 16 }
  );

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 48;
  const pages: Buffer[] = [];
  let commands: Buffer[] = [];
  let y = pageHeight - margin;

  const newPage = () => {
    pages.push(Buffer.concat(commands));
    commands = [];
    y = pageHeight - margin;
  };
  const textCommand = (line: PdfLine) => {
    const font = line.bold ? "F2" : "F1";
    const approxWidth = line.text.length * line.size * 0.52;
    const x =
      line.align === "center"
        ? Math.max(margin, (pageWidth - approxWidth) / 2)
        : margin;
    commands.push(
      Buffer.from(
        `BT /${font} ${line.size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (`,
        "ascii"
      ),
      pdfEscape(line.text),
      Buffer.from(") Tj ET\n", "ascii")
    );
  };

  for (const line of lines) {
    const height = line.size * 1.35 + (line.gapBefore ?? 0);
    if (y - height < margin + 130 && pages.length + commands.length > 0) {
      // Reserva espaço da assinatura apenas quando ela está próxima;
      // nas páginas de texto, usa a página até a margem inferior.
      if (y - height < margin) newPage();
    }
    if (y - height < margin) newPage();
    y -= line.gapBefore ?? 0;
    textCommand(line);
    y -= line.size * 1.35;
  }

  const image = decodePngToRgb(input.signaturePng);
  const imageWidth = Math.min(320, pageWidth - margin * 2);
  const imageHeight = Math.min(130, (imageWidth * image.height) / image.width);
  if (y - imageHeight - 36 < margin) newPage();
  y -= 8;
  const imageY = y - imageHeight;
  commands.push(
    Buffer.from(
      `q ${imageWidth.toFixed(2)} 0 0 ${imageHeight.toFixed(2)} ${margin} ${imageY.toFixed(2)} cm /Im1 Do Q\n` +
        `0.4 w ${margin} ${(imageY - 8).toFixed(2)} m ${(margin + imageWidth).toFixed(2)} ${(imageY - 8).toFixed(2)} l S\n`,
      "ascii"
    )
  );
  y = imageY - 24;
  textCommand({ text: input.signerName, size: 10.5, bold: true });
  pages.push(Buffer.concat(commands));

  const objects: Buffer[] = [];
  const addObject = (body: Buffer | string) => {
    objects.push(typeof body === "string" ? Buffer.from(body, "ascii") : body);
    return objects.length;
  };

  // Objetos fixos: 1 catálogo, 2 páginas, 3/4 fontes, 5 imagem.
  addObject("<< /Type /Catalog /Pages 2 0 R >>");
  addObject(""); // páginas, preenchido depois
  addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const compressedImage = deflateSync(image.rgb);
  addObject(
    Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressedImage.length} >>\nstream\n`,
        "ascii"
      ),
      compressedImage,
      Buffer.from("\nendstream", "ascii"),
    ])
  );

  const pageObjectIds: number[] = [];
  for (const page of pages) {
    const compressed = deflateSync(page);
    const contentId = addObject(
      Buffer.concat([
        Buffer.from(
          `<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`,
          "ascii"
        ),
        compressed,
        Buffer.from("\nendstream", "ascii"),
      ])
    );
    const pageId = addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 5 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageObjectIds.push(pageId);
  }
  objects[1] = Buffer.from(
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjectIds.length} >>`,
    "ascii"
  );

  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "binary")];
  const offsets: number[] = [0];
  let length = chunks[0].length;
  objects.forEach((body, index) => {
    offsets.push(length);
    const header = Buffer.from(`${index + 1} 0 obj\n`, "ascii");
    const footer = Buffer.from("\nendobj\n", "ascii");
    chunks.push(header, body, footer);
    length += header.length + body.length + footer.length;
  });
  const xrefStart = length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, "ascii"));
  return Buffer.concat(chunks);
}
