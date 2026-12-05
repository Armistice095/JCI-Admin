import { api, unwrap } from '$lib/api/client';

/** Pastille « Paiements à vérifier » du menu : nombre de preuves en attente (`meta.statusCounts.AWAITING_VERIFICATION`). */
class PaymentQueue {
  count = $state<number | null>(null);
  #at = 0;
  #busy = false;

  set(n: number) {
    this.count = n;
    this.#at = Date.now();
  }

  /** Recharge le compteur (au plus une fois toutes les 20 s, sauf `force`). Facultatif : un échec ne gêne personne. */
  async refresh(force = false) {
    if (this.#busy || (!force && Date.now() - this.#at < 20_000)) return;
    this.#busy = true;
    try {
      const r = await unwrap(api.GET('/manual-payments', { params: { query: { pageSize: 1 } } }));
      this.set(r.meta.statusCounts.AWAITING_VERIFICATION ?? 0);
    } catch {
      /* la pastille reste sur sa dernière valeur */
    } finally {
      this.#busy = false;
    }
  }
}
export const paymentQueue = new PaymentQueue();

/** Filtres de la liste, gardés en mémoire pour les retrouver au retour depuis une fiche. */
export const paymentFilters = $state({ status: 'AWAITING_VERIFICATION' as 'AWAITING_VERIFICATION' | 'PAID' | 'FAILED' | 'ALL', q: '', eventId: '', page: 1 });
