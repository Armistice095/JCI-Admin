<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import Badge from '$lib/components/Badge.svelte';
  import Button from '$lib/components/Button.svelte';
  import Card from '$lib/components/Card.svelte';
  import ConfirmPaymentModal from '$lib/components/ConfirmPaymentModal.svelte';
  import EmptyState from '$lib/components/EmptyState.svelte';
  import ErrorState from '$lib/components/ErrorState.svelte';
  import RejectPaymentModal from '$lib/components/RejectPaymentModal.svelte';
  import { api, unwrap, type Schemas } from '$lib/api/client';
  import { Resource } from '$lib/utils/resource.svelte';
  import { session } from '$lib/stores/session.svelte';
  import { paymentQueue } from '$lib/stores/paymentQueue.svelte';
  import { toasts } from '$lib/stores/toast.svelte';
  import { momoNetwork, orderStatus, paymentStatus } from '$lib/utils/labels';
  import { formatDateTime, formatFcfa } from '$lib/utils/format';

  const paymentId = $derived(page.params.paymentId!);
  const allowed = $derived(session.can('payment.verify'));

  const res = new Resource(() => unwrap(api.GET('/manual-payments/{paymentId}', { params: { path: { paymentId } } })));
  let loadedAt = $state(0);
  $effect(() => { if (allowed) void res.load().then(() => { loadedAt = Date.now(); }); });
  const d = $derived(res.data && res.data.paymentId === paymentId ? res.data : undefined);
  const awaiting = $derived(d?.status === 'AWAITING_VERIFICATION');

  // Le lien de la capture expire au bout de 10 min : on recharge la fiche avant (8 min), et si l'image échoue à charger.
  onMount(() => {
    const t = setInterval(() => { if (allowed && !document.hidden && Date.now() - loadedAt > 8 * 60_000) void reload(); }, 30_000);
    const wake = () => { if (allowed && !document.hidden && loadedAt && Date.now() - loadedAt > 8 * 60_000) void reload(); };
    document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', wake); };
  });
  async function reload() { await res.reload(); loadedAt = Date.now(); }

  let imgFailed = $state(false);
  let lastImgReload = 0;
  $effect(() => { d?.screenshotUrl; imgFailed = false; }); // nouveau lien signé → on réessaie d'afficher l'image
  function imgError() {
    imgFailed = true;
    if (Date.now() - lastImgReload > 15_000) { lastImgReload = Date.now(); void reload(); }
  }

  const WARN: Record<string, string> = {
    SMS_AMOUNT_DIFFERS: 'Le montant lu dans le SMS ne correspond pas au montant attendu.',
    LATE_SUBMISSION: 'Preuve arrivée après l’expiration : les places ne sont peut-être plus disponibles.',
    NO_PROOF: 'Aucune preuve fournie.'
  };

  // Décisions
  let confirmOpen = $state(false);
  let rejectOpen = $state(false);
  let refundAlert = $state(false);

  async function confirmed(r: Schemas['ManualPaymentConfirmed']) {
    confirmOpen = false;
    void paymentQueue.refresh(true);
    if (r.outcome === 'REFUND_REQUIRED') {
      refundAlert = true; // alerte persistante : l'équipe doit rembourser
      toasts.error('L’argent est reçu mais les places ne sont plus disponibles : remboursez l’acheteur.');
      await reload();
      return;
    }
    toasts.ok(r.outcome === 'FULFILLED' ? 'Billets émis et envoyés par e-mail.' : 'Déjà confirmé.');
    await goto('/paiements-a-verifier');
  }

  const REJECT_MSG: Record<string, string> = {
    CANCELLED: 'Paiement rejeté, commande annulée : les places sont libérées.',
    PENDING_PAYMENT: 'Paiement rejeté : l’acheteur peut renvoyer une preuve.',
    EXPIRED: 'Paiement rejeté : la commande était expirée, l’acheteur devra recommencer son achat.'
  };
  async function rejected(r: Schemas['ManualPaymentRejected']) {
    rejectOpen = false;
    void paymentQueue.refresh(true);
    toasts.ok(REJECT_MSG[r.orderStatus] ?? 'Paiement rejeté.');
    await goto('/paiements-a-verifier');
  }
  async function stale() {
    confirmOpen = false; rejectOpen = false;
    toasts.error('Ce paiement a déjà été traité.');
    void paymentQueue.refresh(true);
    await reload();
  }
  const telHref = (p: string) => 'tel:' + p.replace(/[^\d+]/g, '');
</script>

<a class="back" href="/paiements-a-verifier">← Paiements à vérifier</a>

{#if !allowed}
  <Card><EmptyState title="Accès restreint" text="Vous n’avez pas accès à la vérification des paiements." /></Card>
{:else if res.error && !d}
  {#if res.error.status === 404}
    <Card><EmptyState title="Paiement introuvable" text="Ce paiement n’existe pas ou n’est pas dans votre périmètre."><Button variant="outline" href="/paiements-a-verifier">Retour à la liste</Button></EmptyState></Card>
  {:else}
    <ErrorState error={res.error} onretry={res.reload} />
  {/if}
{:else if !d}
  <div class="sk" style="height:420px;border-radius:16px" aria-busy="true"></div>
{:else}
  <div class="head">
    <div>
      <h1>Commande {d.orderReference}</h1>
      <p class="mut">{d.eventTitle} · <Badge {...paymentStatus(d.status)} /> {#if d.lateSubmission}<Badge tone="err" label="Preuve tardive" dot={false} />{/if}</p>
    </div>
    {#if awaiting}
      <div class="acts">
        <Button variant="outline" onclick={() => (rejectOpen = true)}>Rejeter</Button>
        <Button onclick={() => (confirmOpen = true)}>Confirmer la réception</Button>
      </div>
    {/if}
  </div>

  {#if refundAlert || d.status === 'REFUND_REQUIRED'}
    <div class="alert" role="alert"><b>L’argent est reçu mais les places ne sont plus disponibles : remboursez l’acheteur.</b></div>
  {/if}
  {#each d.warnings as w (w)}
    <div class="warn" role="alert">{WARN[w] ?? w}</div>
  {/each}

  <div class="cols">
    <!-- Gauche : la preuve -->
    <div class="col">
      <Card title="Capture d’écran">
        {#if d.screenshotUrl}
          {#if imgFailed}
            <p class="mut">La capture n’a pas pu être chargée (le lien a peut-être expiré).</p>
            <Button variant="outline" size="sm" onclick={reload}>Recharger la capture</Button>
          {:else}
            {#key d.screenshotUrl}
              <img class="shot" src={d.screenshotUrl} alt="Capture d’écran du message de confirmation du dépôt" onerror={imgError} />
            {/key}
            <a class="open" href={d.screenshotUrl} target="_blank" rel="noopener noreferrer">Ouvrir en grand</a>
          {/if}
        {:else}
          <p class="mut">Aucune capture d’écran.</p>
        {/if}
      </Card>
      <Card title="Texte du SMS">
        {#if d.smsText}<p class="sms">{d.smsText}</p>{:else}<p class="mut">Aucun texte collé.</p>{/if}
        <p class="note">Ce texte est <b>indicatif</b> : seule la vérification sur le compte de l’organisation fait foi.</p>
      </Card>
    </div>

    <!-- Droite : ce qu'il faut retrouver sur le compte -->
    <div class="col">
      <Card title="À retrouver sur le compte de l’organisation">
        <div class="big" aria-label="Montant attendu">{formatFcfa(d.amountToSendXof)}</div>
        <dl class="kv">
          <div><dt>Réseau</dt><dd>{momoNetwork(d.network)}</dd></div>
          <div><dt>Numéro payeur</dt><dd>{d.payerPhone ?? '—'}</dd></div>
          <div><dt>Date d’envoi</dt><dd>{formatDateTime(d.submittedAt)}</dd></div>
        </dl>
      </Card>

      {#if !awaiting}
        <Card title="Décision">
          <dl class="kv">
            <div><dt>Statut du paiement</dt><dd><Badge {...paymentStatus(d.status)} /></dd></div>
            <div><dt>Statut de la commande</dt><dd><Badge {...orderStatus(d.orderStatus)} /></dd></div>
            <div><dt>Date de décision</dt><dd>{formatDateTime(d.verifiedAt)}</dd></div>
            {#if d.receivedAmountXof !== null}<div><dt>Montant reçu</dt><dd>{formatFcfa(d.receivedAmountXof)}</dd></div>{/if}
            {#if d.failureReason}<div class="wide"><dt>Motif du rejet</dt><dd>{d.failureReason}</dd></div>{/if}
          </dl>
        </Card>
      {/if}

      <Card title="Acheteur">
        <dl class="kv">
          <div><dt>Nom</dt><dd>{d.buyerName}</dd></div>
          <div><dt>Téléphone</dt><dd>{#if d.buyerPhone}<a href={telHref(d.buyerPhone)}>{d.buyerPhone}</a>{:else}—{/if}</dd></div>
          <div><dt>E-mail</dt><dd>{d.buyerEmail ?? '—'}</dd></div>
        </dl>
        <p class="note">En cas de doute, appelez l’acheteur.</p>
      </Card>

      <Card title="Billets demandés">
        {#if d.items.length === 0}<p class="mut">Aucun billet.</p>{/if}
        <ul class="ls">
          {#each d.items as it, i (i)}<li><span>{it.quantity} × {it.category}</span><b>{formatFcfa(it.unitPriceXof * it.quantity)}</b></li>{/each}
        </ul>
        <h3>Bénéficiaires</h3>
        {#if d.tickets.length === 0}<p class="mut">Aucun bénéficiaire.</p>{/if}
        <ul class="ls">
          {#each d.tickets as t, i (i)}
            <li><span><b>{t.fullName}</b>{#if t.email || t.phone}<small>{[t.email, t.phone].filter(Boolean).join(' · ')}</small>{/if}</span></li>
          {/each}
        </ul>
      </Card>
    </div>
  </div>

  <ConfirmPaymentModal open={confirmOpen} {paymentId} expectedXof={d.amountToSendXof} onclose={() => (confirmOpen = false)} ondone={confirmed} onstale={stale} />
  <RejectPaymentModal open={rejectOpen} {paymentId} onclose={() => (rejectOpen = false)} ondone={rejected} onstale={stale} />
{/if}

<style>
  .back { display: inline-block; margin-bottom: 14px; color: var(--mut); font-weight: 700; text-decoration: none; min-height: 44px; line-height: 44px; }
  .head { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; margin-bottom: 16px; }
  .head h1 { margin: 0; }
  .head p { margin: 6px 0 0; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .acts { display: flex; gap: 10px; flex-wrap: wrap; }
  .mut { color: var(--mut); }
  .alert { border: 1.5px solid var(--err); background: color-mix(in srgb, var(--err) 10%, transparent); color: var(--err); border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; }
  .warn { background: color-mix(in srgb, var(--wait) 14%, transparent); border-left: 4px solid var(--wait); border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; font-weight: 600; }
  .cols { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  .col { display: grid; gap: 20px; }
  @media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
  .shot { width: 100%; max-height: 70vh; object-fit: contain; border-radius: 12px; border: 1px solid var(--line); background: var(--soft); display: block; }
  .open { display: inline-block; margin-top: 10px; color: var(--violet); font-weight: 700; }
  .sms { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--soft); border-radius: 10px; padding: 12px 14px; margin: 0 0 10px; font-size: 14.5px; }
  .note { color: var(--mut); font-size: 13.5px; margin: 8px 0 0; }
  .big { font-size: 44px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; margin: 4px 0 16px; font-variant-numeric: tabular-nums; }
  .kv { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px 20px; margin: 0; }
  .kv dt { color: var(--mut); font-size: 13px; }
  .kv dd { margin: 2px 0 0; overflow-wrap: anywhere; font-weight: 600; }
  .kv .wide { grid-column: 1 / -1; }
  h3 { font-size: 15px; font-weight: 800; margin: 18px 0 6px; }
  .ls { list-style: none; margin: 0; padding: 0; }
  .ls li { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-top: 1px solid var(--line); }
  .ls li:first-child { border-top: 0; }
  .ls small { display: block; color: var(--mut); font-size: 13px; }
  .sk { background: linear-gradient(90deg, var(--soft), var(--line), var(--soft)); background-size: 200% 100%; animation: sh 1.2s linear infinite; }
  @keyframes sh { to { background-position: -200% 0; } }
</style>
