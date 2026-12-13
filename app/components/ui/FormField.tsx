"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  ReactElement,
  ReactNode,
} from "react";
import { fieldErrorId, fieldHintId, fieldId } from "@/app/lib/fieldErrors";

/**
 * Campo de formulário acessível: label associada (htmlFor/id),
 * mensagem de erro ligada por aria-describedby + aria-invalid e
 * dica opcional. O controle (input/select/textarea, mesmo dentro de
 * uma div com ícone) recebe id e os atributos ARIA automaticamente.
 *
 * Contraste: bordas slate-500 (4.76:1), anel de foco blue-600
 * (5.17:1), erro red-700 sobre branco (5.91:1).
 */

const CONTROL_TYPES = new Set(["input", "select", "textarea"]);

function injectControlProps(
  node: ReactNode,
  props: Record<string, unknown>,
  state: { injected: boolean } = { injected: false }
): ReactNode {
  if (state.injected || node === null || node === undefined) return node;
  if (Array.isArray(node)) {
    // Children.map atribui keys automaticamente aos filhos.
    return Children.map(node, (child) =>
      injectControlProps(child, props, state)
    );
  }
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<Record<string, unknown>>;
  if (typeof element.type === "string" && CONTROL_TYPES.has(element.type)) {
    state.injected = true;
    return cloneElement(element, props);
  }
  const children = (element.props as { children?: ReactNode }).children;
  if (children) {
    return cloneElement(element, {
      children: injectControlProps(children, props, state),
    } as Record<string, unknown>);
  }
  return node;
}

export function inputClassName(hasError = false, extra = ""): string {
  const border = hasError
    ? "border-red-600 focus:ring-red-600 focus:border-red-600"
    : "border-slate-500 focus:ring-blue-600 focus:border-blue-600";
  return `w-full min-h-11 px-3 py-2.5 border ${border} rounded-lg text-gray-700 bg-white focus:outline-none focus:ring-2 transition disabled:opacity-50 disabled:bg-slate-50 ${extra}`;
}

export function inputWithIconClassName(hasError = false, extra = ""): string {
  return inputClassName(hasError, `pl-10 pr-4 ${extra}`);
}

interface FormFieldProps {
  /** nome do campo (gera id `field-<name>`) */
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export default function FormField({
  name,
  label,
  required = false,
  hint,
  error,
  children,
}: FormFieldProps) {
  const id = fieldId(name);
  const describedBy =
    [error ? fieldErrorId(name) : null, hint ? fieldHintId(name) : null]
      .filter(Boolean)
      .join(" ") || undefined;

  const control = injectControlProps(children, {
    id,
    name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    "aria-required": required ? true : undefined,
  });

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-slate-700 mb-1.5"
      >
        {label}
        {required && (
          <span className="text-red-700" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {control}
      {hint && (
        <p id={fieldHintId(name)} className="text-sm text-slate-500 mt-1.5">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={fieldErrorId(name)}
          role="alert"
          className="text-sm font-medium text-red-700 mt-1.5"
        >
          {error}
        </p>
      )}
    </div>
  );
}

/** Wrapper para checkboxes com label clicável e erro associado. */
export function CheckboxField({
  name,
  error,
  children,
}: {
  name: string;
  error?: string;
  children: ReactNode;
}) {
  const id = fieldId(name);
  return (
    <div>
      <label htmlFor={id} className="flex items-start gap-3 cursor-pointer min-h-11">
        {children}
      </label>
      {error && (
        <p
          id={fieldErrorId(name)}
          role="alert"
          className="text-sm font-medium text-red-700 mt-1.5"
        >
          {error}
        </p>
      )}
    </div>
  );
}
