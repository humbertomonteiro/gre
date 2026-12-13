import Link from "next/link";
import { PRIVACY_POLICY_VERSION } from "@/core/application/privacy/privacyPolicy";

export const metadata = {
  title: "Política de Privacidade — Seu GRE",
  description:
    "Como o Seu GRE trata os dados de alunos, responsáveis e professores (LGPD).",
};

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-slate-800">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-slate-600">
        {children}
      </div>
    </section>
  );
}

export default function PrivacidadePage() {
  const contactEmail = process.env.NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL?.trim();

  return (
    <main className="min-h-screen bg-slate-50 py-10 px-4">
      <article className="mx-auto max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 space-y-8">
        <header className="space-y-2">
          <h1 className="text-2xl font-bold text-slate-800">
            Política de Privacidade
          </h1>
          <p className="text-sm text-slate-500">
            Versão {PRIVACY_POLICY_VERSION} · Seu GRE — Gerenciador de Reforço
            Escolar
          </p>
          <p className="text-sm leading-relaxed text-slate-600">
            Esta política explica, de forma simples, quais dados pessoais são
            tratados no Seu GRE, para quê, com quem são compartilhados e
            quais são os seus direitos, conforme a Lei Geral de Proteção de
            Dados (Lei nº 13.709/2018 — LGPD).
          </p>
        </header>

        <Section title="1. Quem é o controlador dos dados">
          <p>
            O controlador dos dados dos alunos é o{" "}
            <strong>professor ou escola de reforço</strong> que utiliza o Seu
            GRE para gerenciar suas turmas: é ele quem decide quais dados
            cadastrar e responde pelo tratamento perante os responsáveis. O
            Seu GRE é a ferramenta utilizada para esse gerenciamento e trata
            os dados seguindo as instruções do controlador.
          </p>
          <p>
            Os dados da conta do professor (nome e e-mail de acesso) são
            tratados para viabilizar o uso do sistema.
          </p>
        </Section>

        <Section title="2. Quais dados são coletados">
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Do aluno:</strong> nome, data de nascimento, série/ano,
              escola, endereço, data de início do atendimento e anotações
              pedagógicas feitas pelo professor.
            </li>
            <li>
              <strong>Dados de saúde do aluno (dados sensíveis):</strong>{" "}
              alergias, medicamentos em uso, dificuldades cognitivas e
              dificuldades escolares, quando o responsável opta por
              compartilhá-los para o cuidado adequado da criança.
            </li>
            <li>
              <strong>Do responsável:</strong> nome, telefone e, opcionalmente,
              e-mail para avisos e cobranças.
            </li>
            <li>
              <strong>Financeiros:</strong> valor da mensalidade, dia de
              vencimento, histórico de pagamentos e transações do reforço.
            </li>
            <li>
              <strong>Do professor:</strong> nome, e-mail e credenciais de
              acesso (a senha é gerenciada pelo serviço de autenticação e
              nunca fica armazenada no banco de dados do sistema).
            </li>
            <li>
              <strong>Consentimentos:</strong> registros de autorização do
              responsável (tratamento de dados, WhatsApp e e-mail), com data
              e versão desta política.
            </li>
          </ul>
        </Section>

        <Section title="3. Para que os dados são usados">
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              Gerenciar alunos, turmas, anotações pedagógicas e relatórios do
              reforço escolar.
            </li>
            <li>
              Controlar mensalidades e pagamentos, incluindo lembretes de
              vencimento e de atraso ao responsável pelos canais autorizados.
            </li>
            <li>
              Cuidar da segurança e do bem-estar do aluno durante o
              atendimento (uso das informações de saúde compartilhadas).
            </li>
            <li>Emitir contratos e relatórios solicitados pelo professor.</li>
            <li>
              Enviar avisos importantes da escola ao responsável, quando
              autorizado.
            </li>
          </ul>
          <p>
            Os dados <strong>não</strong> são vendidos nem usados para
            publicidade.
          </p>
        </Section>

        <Section title="4. Bases legais">
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Consentimento do responsável</strong> (art. 7º, I):
              cadastro do aluno e comunicações por WhatsApp e e-mail.
            </li>
            <li>
              <strong>Consentimento específico para dados sensíveis</strong>{" "}
              (art. 11, I): informações de saúde do aluno só são registradas
              com autorização expressa do responsável.
            </li>
            <li>
              <strong>Execução de contrato</strong> (art. 7º, V): gestão das
              mensalidades e do atendimento contratado.
            </li>
            <li>
              <strong>Proteção de crianças e adolescentes</strong> (art. 14):
              o tratamento de dados de menores ocorre em seu melhor
              interesse, com consentimento de pelo menos um dos pais ou do
              responsável legal.
            </li>
          </ul>
        </Section>

        <Section title="5. Compartilhamento com operadores">
          <p>
            Para funcionar, o Seu GRE utiliza serviços de terceiros que
            tratam dados apenas na medida necessária à prestação do serviço:
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Google Firebase</strong> — autenticação de usuários e
              banco de dados.
            </li>
            <li>
              <strong>Vercel</strong> — hospedagem da aplicação.
            </li>
            <li>
              <strong>Meta (WhatsApp)</strong> — envio de lembretes por
              WhatsApp, apenas para responsáveis que autorizaram esse canal.
            </li>
            <li>
              <strong>Resend</strong> — envio de e-mails de lembrete e avisos,
              apenas para responsáveis que autorizaram esse canal.
            </li>
          </ul>
          <p>
            Nenhum outro compartilhamento é realizado, salvo obrigação legal
            ou ordem de autoridade competente.
          </p>
        </Section>

        <Section title="6. Por quanto tempo os dados ficam guardados">
          <p>
            Os dados são mantidos enquanto o aluno estiver matriculado no
            reforço e pelo período necessário ao cumprimento de obrigações
            legais e contratuais. Ao excluir um aluno ou a conta, os dados
            correspondentes são eliminados do sistema. Dados de saúde são
            eliminados imediatamente se o responsável revogar o
            consentimento de tratamento.
          </p>
        </Section>

        <Section title="7. Seus direitos (art. 18 da LGPD)">
          <p>
            O responsável pelo aluno (e o professor, quanto aos seus dados)
            pode, a qualquer momento:
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Confirmar a existência de tratamento e acessar os dados.</li>
            <li>Corrigir dados incompletos, inexatos ou desatualizados.</li>
            <li>
              Solicitar a anonimização, o bloqueio ou a eliminação de dados
              desnecessários ou tratados em desconformidade com a LGPD.
            </li>
            <li>
              Obter a portabilidade dos dados em formato estruturado (o
              sistema permite exportar os dados do aluno e da conta em JSON).
            </li>
            <li>
              Revogar o consentimento, com a eliminação dos dados tratados
              com base nele (como as informações de saúde).
            </li>
            <li>Obter informações sobre compartilhamentos realizados.</li>
          </ul>
          <p>
            A exportação e a exclusão podem ser feitas diretamente no
            sistema pelo professor. Para os demais pedidos, utilize o canal
            de contato abaixo.
          </p>
        </Section>

        <Section title="8. Como falar conosco">
          {contactEmail ? (
            <p>
              Para exercer seus direitos ou tirar dúvidas sobre privacidade,
              escreva para{" "}
              <a
                href={`mailto:${contactEmail}`}
                className="text-blue-600 font-medium hover:underline"
              >
                {contactEmail}
              </a>
              .
            </p>
          ) : (
            <p>
              Para exercer seus direitos ou tirar dúvidas sobre privacidade,
              fale diretamente com a escola/professor responsável pelo
              atendimento do aluno, que é o controlador dos dados.
            </p>
          )}
        </Section>

        <Section title="9. Segurança">
          <p>
            O acesso aos dados é restrito ao professor dono da conta, com
            autenticação individual e regras de acesso que isolam os dados
            de cada escola. Senhas nunca são armazenadas no banco de dados
            do sistema. Os consentimentos são registrados com data e versão
            desta política.
          </p>
        </Section>

        <Section title="10. Atualizações desta política">
          <p>
            Esta política pode ser atualizada. Quando uma nova versão for
            publicada, o sistema sinaliza os alunos cujo consentimento foi
            coletado em versão anterior, para que o responsável possa
            confirmar novamente a autorização.
          </p>
        </Section>

        <footer className="border-t border-slate-100 pt-6 flex flex-wrap gap-4 text-sm">
          <Link
            href="/login"
            className="text-blue-600 font-medium hover:underline"
          >
            Voltar para o login
          </Link>
          <Link
            href="/dashboard"
            className="text-blue-600 font-medium hover:underline"
          >
            Ir para o painel
          </Link>
        </footer>
      </article>
    </main>
  );
}
