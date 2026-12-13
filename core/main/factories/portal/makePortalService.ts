import { PortalService } from "@/core/application/portal/portalService";
import { getPortalSecret } from "@/core/application/portal/portalSecurity";
import { AdminPortalRepository } from "@/core/infra/firebase-admin/repositories/AdminPortalRepository";
import { AdminFinanceSettingsRepository } from "@/core/infra/firebase-admin/repositories/AdminFinanceSettingsRepository";
import { AdminPricingSettingsRepository } from "@/core/infra/firebase-admin/repositories/AdminPricingSettingsRepository";
import { makeEmailProvider } from "@/core/main/factories/email/makeEmailProvider";

/** Monta o serviço do portal com o repositório Admin e o provedor de e-mail configurado. */
export function makePortalService(): PortalService {
  return new PortalService(
    new AdminPortalRepository(),
    makeEmailProvider(),
    getPortalSecret(),
    // Multa exibida à família segue a configuração do dono
    // (financeSettings), como no financeiro e nos lembretes.
    new AdminFinanceSettingsRepository(),
    // Desconto de pontualidade exibido à família segue as tabelas
    // de preços do dono.
    new AdminPricingSettingsRepository()
  );
}
