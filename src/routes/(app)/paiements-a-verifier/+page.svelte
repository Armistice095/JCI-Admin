<script lang="ts">
  import { onMount } from 'svelte';
  import Badge from '$lib/components/Badge.svelte';
  import Button from '$lib/components/Button.svelte';
  import Card from '$lib/components/Card.svelte';
  import EmptyState from '$lib/components/EmptyState.svelte';
  import ErrorState from '$lib/components/ErrorState.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import PageHeader from '$lib/components/PageHeader.svelte';
  import Pagination from '$lib/components/Pagination.svelte';
  import SearchInput from '$lib/components/SearchInput.svelte';
  import Table from '$lib/components/Table.svelte';
  import { api, unwrap } from '$lib/api/client';
  import { Resource } from '$lib/utils/resource.svelte';
  import { session } from '$lib/stores/session.svelte';
  import { paymentFilters as f, paymentQueue } from '$lib/stores/paymentQueue.svelte';
  import { momoNetwork, paymentStatus } from '$lib/utils/labels';
  import { formatFcfa, formatRelativeDay, formatRelativeTime } from '$lib/utils/format';

  type Tab = typeof f.status;
  const allowed = $derived(session.can('payment.verify'));

  const res = new Resource(() =>
    unwrap(
      api.GET('/manual-payments', {
        params: { query: { page: f.page, pageSize: 20, status: f.status, ...(f.eventId && { eventId: f.eventId }), ...(f.q && { q: f.q }) } }
      })
    )
  );
  $effect(() => { if (allowed) void res.load(); });

  // Filtre par événement (facultatif : si la liste ne charge pas, le filtre est simplement absent).
  const events = new Resource(() => unwrap(api.GET('/events', { params: { query: { pageSize: 100, sort: 'startsAt' } } })));
  $effect(() => { if (allowed) void events.load(); });

  const counts = $derived(res.data?.meta.statusCounts ?? {});
  // La pastille du menu reste globale : on ne la met à jour qu'avec une réponse sans filtre de recherche ni d'événement.
  $effect(() => {
    if (res.data && !f.q && !f.eventId) paymentQueue.set(res.data.meta.statusCounts.AWAITING_VERIFICATION ?? 0);
  });

  const tabs: { v: Tab; label: string }[] = [
    { v: 'AWAITING_VERIFICATION', label: 'À vérifier' },
    { v: 'PAID', label: 'Confirmés' },
    { v: 'FAILED', label: 'Rejetés' },
    { v: 'ALL', label: 'Tous' }
  ];
  const pick = (v: Tab) => { f.status = v; f.page = 1; };
  const filtered = $derived(!!f.q || !!f.eventId);
  const reset = () => { f.q = ''; f.eventId = ''; f.page = 1; };

  // Lignes très anciennes : plus de 2 h d'attente (seulement pour les preuves encore à vérifier).
  let now = $state(Date.now());
  onMount(() => { const t = setInterval(() => (now = Date.now()), 60_000); return () => clearInterval(t); });
  const OLD_MS = 2 * 3_600_000;
  const isOld = (r: { status: string; submittedAt: string | null }) =>
    r.status === 'AWAITING_VERIFICATION' && !!r.submittedAt && now - Date.parse(r.submittedAt) > OLD_MS;

  const EMPTY: Record<Tab, { title: string; text: string }> = {
    AWAITING_VERIFICATION: { title: 'Aucun paiement à vérifier', text: 'Les preuves de dépôt envoyées par les acheteurs apparaîtront ici, les plus anciennes en premier.' },
    PAID: { title: 'Aucun paiement confirmé', text: 'Les paiements que vous confirmez apparaîtront ici.' },
    FAILED: { title: 'Aucun paiement rejeté', text: 'Les paiements que vous rejetez apparaîtront ici.' },
    ALL: { title: 'Aucun paiement', text: 'Les preuves de dépôt apparaîtront ici dès qu’un acheteur en envoie une.' }
  };
</script>

<PageHeader title="Paiements à vérifier" subtitle="Dépôts Mobile Money : comparez avec le compte de l’organisation, puis confirmez ou rejetez." />

{#if !allowed}
  <Card><EmptyState title="Accès restreint" text="Vous n’avez pas accès à la vérification des paiements." /></Card>
{:else}
  <Card>
    <div class="bar">
      <SearchInput width={380} placeholder="Référence, nom ou téléphone" label="Rechercher un paiement" bind:value={f.q} onsearch={() => (f.page = 1)} />
      {#if events.data && events.data.data.length > 0}
        <label class="ev">
          <span class="vh">Événement</span>
          <select bind:value={f.eventId} onchange={() => (f.page = 1)}>
            <option value="">Tous les événements</option>
            {#each events.data.data as e (e.id)}<option value={e.id}>{e.title}</option>{/each}
          </select>
        </label>
      {/if}
    </div>

    <div class="tabs" role="tablist" aria-label="Statut des paiements">
      {#each tabs as t (t.v)}
        <button role="tab" class="tab" aria-selected={f.status === t.v} onclick={() => pick(t.v)}>
          {t.label}<b class:hot={t.v === 'AWAITING_VERIFICATION' && (counts.AWAITING_VERIFICATION ?? 0) > 0}>{counts[t.v === 'ALL' ? 'ALL' : t.v] ?? 0}</b>
        </button>
      {/each}
    </div>

    <div role="tabpanel">
      {#if res.error && !res.data}
        <ErrorState error={res.error} onretry={res.reload} />
      {:else if !res.data}
        <div class="sk" style="height:300px;border-radius:12px" aria-busy="true"></div>
      {:else if res.data.data.length === 0}
        {#if filtered}
          <EmptyState title="Aucun résultat" text="Aucun paiement ne correspond à ces critères.">
            <Button variant="outline" onclick={reset}>Réinitialiser les filtres</Button>
          </EmptyState>
        {:else}
          <EmptyState title={EMPTY[f.status].title} text={EMPTY[f.status].text} />
        {/if}
      {:else}
        <div class:busy={res.loading}>
          <Table minWidth={980}>
            <thead>
              <tr>
                <th>Commande</th><th>Événement</th><th>Acheteur</th><th>Réseau</th><th class="num">Montant à retrouver</th>
                <th>Numéro payeur</th><th>Envoyé</th><th>Capture</th>{#if f.status === 'ALL'}<th>Statut</th>{/if}<th class="num"></th>
              </tr>
            </thead>
            <tbody>
              {#each res.data.data as r (r.paymentId)}
                <tr class:old={isOld(r)}>
                  <td>
                    <a class="ref" href="/paiements-a-verifier/{r.paymentId}"><b>{r.orderReference}</b></a>
                    {#if r.lateSubmission}<Badge tone="err" label="Preuve tardive" dot={false} />{/if}
                  </td>
                  <td class="ellip" title={r.eventTitle}>{r.eventTitle}</td>
                  <td><b>{r.buyerName}</b>{#if r.buyerPhone}<small>{r.buyerPhone}</small>{/if}</td>
                  <td>{momoNetwork(r.network)}</td>
                  <td class="num"><b>{formatFcfa(r.amountToSendXof)}</b></td>
                  <td>{r.payerPhone ?? '—'}</td>
                  <td>
                    {#if r.submittedAt}
                      {formatRelativeDay(r.submittedAt)}
                      {#if isOld(r)}<small class="age">En attente depuis {formatRelativeTime(r.submittedAt, new Date(now)).replace('il y a ', '')}</small>{/if}
                    {:else}—{/if}
                  </td>
                  <td>
                    {#if r.hasScreenshot}<span class="shot"><Icon name="image" label="Capture d’écran jointe" /></span>{:else}<span class="mut" role="img" aria-label="Pas de capture d’écran">—</span>{/if}
                  </td>
                  {#if f.status === 'ALL'}<td><Badge {...paymentStatus(r.status)} /></td>{/if}
                  <td class="num"><Button size="sm" variant={r.status === 'AWAITING_VERIFICATION' ? 'primary' : 'outline'} href="/paiements-a-verifier/{r.paymentId}" aria-label="{r.status === 'AWAITING_VERIFICATION' ? 'Vérifier' : 'Voir'} le paiement {r.orderReference}">{r.status === 'AWAITING_VERIFICATION' ? 'Vérifier' : 'Voir'}</Button></td>
                </tr>
              {/each}
            </tbody>
          </Table>
          <Pagination {...res.data.meta} onpage={(p) => (f.page = p)} />
        </div>
      {/if}
    </div>
  </Card>
{/if}

<style>
  .bar { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 14px; align-items: center; }
  .ev select { min-height: 44px; border: 1px solid var(--line); border-radius: 12px; padding: 0 14px; background: var(--card); color: var(--ink); font: 500 14px var(--font); max-width: 100%; }
  .tabs { display: flex; gap: 4px; overflow-x: auto; border-bottom: 1px solid var(--line); margin-bottom: 14px; }
  .tab { display: inline-flex; gap: 8px; align-items: center; padding: 14px 14px; border: 0; background: none; color: var(--mut); font: 700 15px var(--font); cursor: pointer; white-space: nowrap; position: relative; }
  .tab[aria-selected='true'] { color: var(--ink); }
  .tab[aria-selected='true']::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: -1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--violet); }
  .tab b { background: var(--soft); border-radius: 99px; padding: 1px 9px; font-size: 13px; color: var(--ink); }
  .tab b.hot { background: var(--err); color: #fff; }
  .ref { color: var(--ink); text-decoration: none; margin-right: 6px; }
  .ref:hover { text-decoration: underline; }
  .ellip { max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
  .mut { color: var(--mut); }
  .shot { color: var(--violet); display: inline-flex; }
  tr.old { background: color-mix(in srgb, var(--err) 8%, transparent) !important; box-shadow: inset 4px 0 0 var(--err); }
  .age { color: var(--err); font-weight: 700; }
  .busy { opacity: 0.6; transition: opacity 0.15s; }
  .sk { background: linear-gradient(90deg, var(--soft), var(--line), var(--soft)); background-size: 200% 100%; animation: sh 1.2s linear infinite; }
  @keyframes sh { to { background-position: -200% 0; } }
</style>
