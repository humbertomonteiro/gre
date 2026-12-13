"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { ListSkeleton } from "@/app/components/feedback/Skeleton";

/**
 * Rota antiga do contrato: o documento agora vive na aba de
 * Documentos do aluno (com os dados da escola e do contrato).
 */
export default function ContratoRedirectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  useEffect(() => {
    router.replace(`/dashboard/student/${id}/documentos?doc=contrato`);
  }, [id, router]);

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <ListSkeleton />
    </div>
  );
}
