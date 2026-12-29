"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Eraser, FileText, MessageCircle } from "lucide-react";
import DocumentView from "@/app/components/documents/DocumentView";
import type { DocumentModel } from "@/core/application/documents/documentTypes";
import type { ContractSummary } from "@/core/application/contractSignature/contractSignature";

interface PublicContract {
  studentName: string;
  guardianName: string;
  roleLabel: string;
  schoolName: string;
  version: number;
  contractHash: string;
  snapshot: DocumentModel;
  summary: ContractSummary;
  status: "visualizado" | "assinado";
  signedAt: string | null;
  signerName: string | null;
  disagreeWhatsAppUrl: string | null;
}

interface SignResult {
  signedAtLabel: string;
  signerName: string;
  summary: ContractSummary;
  copyLink: string;
  copyDeliveryMode: "meta" | "manual_whatsapp";
  copyDeliveryState: "preparado" | "enviado" | "falhou";
}

export default function ContractSignaturePage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicContract | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readToEnd, setReadToEnd] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [signerName, setSignerName] = useState("");
  const [hasSignature, setHasSignature] = useState(false);
  const [signing, setSigning] = useState(false);
  const [result, setResult] = useState<SignResult | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeLengthRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `/api/contract-signatures/public/${encodeURIComponent(token)}`,
          { cache: "no-store" }
        );
        const payload = (await response.json().catch(() => null)) as
          | PublicContract
          | { error?: string }
          | null;
        if (!response.ok) {
          throw new Error(
            payload && "error" in payload && payload.error
              ? payload.error
              : "Não foi possível abrir o contrato."
          );
        }
        if (!cancelled) {
          const contract = payload as PublicContract;
          setData(contract);
          setSignerName(contract.guardianName);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Não foi possível abrir o contrato."
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const checkScrollEnd = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) {
      setReadToEnd(true);
    }
  }, []);

  useEffect(() => {
    if (!data || data.status === "assinado") return;
    const frame = requestAnimationFrame(checkScrollEnd);
    return () => cancelAnimationFrame(frame);
  }, [data, checkScrollEnd]);

  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(280, Math.round(rect.width));
    const height = 180;
    if (canvas.width !== Math.round(width * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = "#0f172a";
      }
    }
  }, []);

  useEffect(() => {
    if (readToEnd) setupCanvas();
  }, [readToEnd, setupCanvas]);

  const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const startDraw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!readToEnd) return;
    setupCanvas();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    lastPointRef.current = pointFromEvent(event);
  };

  const moveDraw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const point = pointFromEvent(event);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    strokeLengthRef.current += Math.hypot(
      point.x - lastPointRef.current.x,
      point.y - lastPointRef.current.y
    );
    if (strokeLengthRef.current > 24) setHasSignature(true);
    lastPointRef.current = point;
  };

  const endDraw = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    strokeLengthRef.current = 0;
    setHasSignature(false);
  };

  const canSign =
    readToEnd && accepted && signerName.trim().includes(" ") && hasSignature && !signing;

  const sign = async () => {
    if (!canSign || !canvasRef.current) return;
    setSigning(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/contract-signatures/public/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accepted,
            readToEnd,
            signerName: signerName.trim(),
            signaturePng: canvasRef.current.toDataURL("image/png"),
          }),
        }
      );
      const payload = (await response.json().catch(() => null)) as
        | SignResult
        | { error?: string }
        | null;
      if (!response.ok) {
        throw new Error(
          payload && "error" in payload && payload.error
            ? payload.error
            : "Não foi possível assinar. Tente novamente."
        );
      }
      setResult(payload as SignResult);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível assinar.");
    } finally {
      setSigning(false);
    }
  };

  if (error && !data) {
    return (
      <main className="min-h-dvh bg-slate-100 px-4 py-10">
        <section className="mx-auto max-w-md rounded-2xl bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">Contrato</h1>
          <p className="mt-3 text-slate-700" role="alert">{error}</p>
          <p className="mt-2 text-sm text-slate-500">
            Peça um novo link à escola pelo WhatsApp.
          </p>
        </section>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="min-h-dvh bg-slate-100 px-4 py-10" aria-busy="true">
        <p className="mx-auto max-w-md rounded-2xl bg-white p-6 text-slate-700 shadow-sm">
          Abrindo o contrato...
        </p>
      </main>
    );
  }

  if (result || data.status === "assinado") {
    const summary = result?.summary ?? data.summary;
    return (
      <main className="min-h-dvh bg-slate-100 px-4 py-8">
        <section className="mx-auto max-w-md rounded-2xl bg-white p-6 shadow-sm">
          <CheckCircle2 className="h-12 w-12 text-emerald-600" aria-hidden="true" />
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            Contrato assinado
          </h1>
          <p className="mt-2 text-slate-700">
            {result
              ? `Assinado por ${result.signerName} em ${result.signedAtLabel}.`
              : `Este contrato já foi assinado${data.signerName ? ` por ${data.signerName}` : ""}.`}
          </p>
          <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">Resumo do contrato</p>
            <ul className="mt-2 space-y-1">
              <li>Valor: {summary.amountLabel}</li>
              <li>Vencimento: dia {summary.paymentDay} de cada mês</li>
              <li>Duração: {summary.durationLabel}</li>
              <li>Cancelamento: {summary.cancellationRule}</li>
            </ul>
          </div>
          {result && (
            <>
              <a
                href={result.copyLink}
                className="mt-5 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white"
              >
                <FileText className="h-5 w-5" aria-hidden="true" />
                Baixar cópia em PDF
              </a>
              <p className="mt-3 text-sm text-slate-600">
                {result.copyDeliveryState === "enviado"
                  ? "A cópia também foi enviada para o seu WhatsApp."
                  : "Guarde o PDF baixado. A escola também pode reenviar a cópia pelo WhatsApp."}
              </p>
            </>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-slate-100 px-3 py-4 sm:px-4 sm:py-8">
      <div className="mx-auto max-w-3xl">
        <header className="mb-3 rounded-2xl bg-white p-4 shadow-sm sm:p-5">
          <p className="text-sm font-medium text-blue-700">{data.schoolName}</p>
          <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
            Contrato de {data.studentName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {data.roleLabel}: {data.guardianName} · versão {data.version}
          </p>
          <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
            Role o contrato até o final. Só depois a assinatura é liberada.
          </p>
        </header>

        <div
          ref={scrollRef}
          onScroll={checkScrollEnd}
          data-testid="contract-scroll"
          className="max-h-[62dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-sm"
          aria-label="Texto completo do contrato"
          tabIndex={0}
        >
          <DocumentView document={data.snapshot} schoolName={data.schoolName} />
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 text-center text-sm font-medium text-slate-700">
            Fim do contrato
          </div>
        </div>

        <section
          className={`mt-3 rounded-2xl bg-white p-4 shadow-sm sm:p-5 ${readToEnd ? "" : "opacity-60"}`}
        >
          <h2 className="text-lg font-bold text-slate-900">Assinar</h2>
          {!readToEnd && (
            <p className="mt-1 text-sm text-slate-600">
              Continue rolando o contrato acima até aparecer “Fim do contrato”.
            </p>
          )}

          <label className="mt-4 flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
            <input
              type="checkbox"
              checked={accepted}
              disabled={!readToEnd}
              onChange={(event) => setAccepted(event.target.checked)}
              className="mt-1 h-5 w-5 shrink-0"
            />
            <span className="font-medium text-slate-800">
              Li e concordo com o contrato
            </span>
          </label>

          <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="signer-name">
            Nome completo
          </label>
          <input
            id="signer-name"
            value={signerName}
            disabled={!readToEnd}
            onChange={(event) => setSignerName(event.target.value)}
            autoComplete="name"
            className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 py-2 text-base disabled:bg-slate-100"
            placeholder="Digite seu nome completo"
          />

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-slate-700" id="signature-label">
              Assinatura com o dedo
            </p>
            <button
              type="button"
              onClick={clearSignature}
              disabled={!readToEnd || !hasSignature}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              <Eraser className="h-4 w-4" aria-hidden="true" />
              Limpar e assinar de novo
            </button>
          </div>
          <canvas
            ref={canvasRef}
            aria-labelledby="signature-label"
            data-testid="signature-canvas"
            className="mt-2 h-[180px] w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
            onPointerDown={startDraw}
            onPointerMove={moveDraw}
            onPointerUp={endDraw}
            onPointerCancel={endDraw}
            onPointerLeave={endDraw}
          />
          {!hasSignature && readToEnd && (
            <p className="mt-1 text-sm text-slate-500">
              Desenhe sua assinatura dentro do espaço acima.
            </p>
          )}

          {error && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={() => void sign()}
            disabled={!canSign}
            className="mt-5 flex min-h-14 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-3 text-lg font-bold text-white disabled:bg-slate-300 disabled:text-slate-600"
          >
            {signing ? "Assinando..." : "Assinar e aceitar"}
          </button>

          {data.disagreeWhatsAppUrl ? (
            <a
              href={data.disagreeWhatsAppUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Não concordo
            </a>
          ) : (
            <p className="mt-3 text-center text-sm text-slate-500">
              Se não concordar, fale com a escola antes de assinar.
            </p>
          )}
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            Ao assinar, ficam registrados nome, assinatura, data/hora e a versão
            exata deste contrato (hash {data.contractHash.slice(0, 12)}...).
          </p>
        </section>
      </div>
    </main>
  );
}
