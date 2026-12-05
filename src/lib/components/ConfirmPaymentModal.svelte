<script lang="ts">
  import { untrack } from 'svelte';
  import Button from './Button.svelte';
  import Field from './Field.svelte';
  import Modal from './Modal.svelte';
  import { api, unwrap, type Schemas } from '$lib/api/client';
  import { ApiError } from '$lib/api/errors';
  import { formatFcfa } from '$lib/utils/format';

  interface Props {
    open: boolean;
    paymentId: string;
    /** Montant que l'acheteur devait envoyer (peut être absent). */
    expectedXof: number | null;
    onclose: () => void;
    ondone: (r: Schemas['ManualPaymentConfirmed']) => void;
    /** 409 : le paiement a déjà été traité, l'écran doit se recharger. */
    onstale: () => void;
  }
  let { open, paymentId, expectedXof, onclose, ondone, onstale }: Props = $props();

  let ack = $state(false);
  let received = $state('');
  let busy = $state(false);
  let err = $state('');
  let amountErr = $state('');

  // À chaque ouverture : case décochée, montant reçu prérempli avec le montant attendu.
  $effect(() => {
    if (!open) return;
    untrack(() => { ack = false; received = expectedXof !== null ? String(expectedXof) : ''; err = ''; amountErr = ''; busy = false; });
  });

  const what = $derived(expectedXof !== null ? formatFcfa(expectedXof) : 'le montant attendu');

  async function confirm() {
    if (busy || !ack) return;
    err = ''; amountErr = '';
    const raw = received.replace(/[\s\u00a0\u202f]/g, ''); // « 6 300 » collé avec espaces accepté
    let amount: number | undefined;
    if (raw !== '') {
      amount = Number(raw);
      if (!Number.isInteger(amount) || amount < 1) { amountErr = 'Saisissez un montant entier supérieur à 0.'; return; }
    }
    busy = true;
    try {
      const r = await unwrap<Schemas['ManualPaymentConfirmed']>(
        api.POST('/manual-payments/{paymentId}/confirm', {
          params: { path: { paymentId } },
          body: { receivedConfirmed: true, ...(amount !== undefined && { receivedAmountXof: amount }) }
        })
      );
      ondone(r);
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 422) amountErr = e.fields.receivedAmountXof ?? '';
        if (!amountErr) err = e.message; // message du serveur (ex. montant inférieur à celui attendu)
        if (e.status === 409) onstale();
      } else err = 'Une erreur est survenue. Réessayez.';
    } finally {
      busy = false;
    }
  }
</script>

<Modal {open} title="Confirmer la réception du dépôt" {onclose}>
  <p>Les billets seront émis et envoyés par e-mail à l’acheteur. À ne faire qu’<b>après avoir vérifié sur le compte de l’organisation</b>.</p>
  {#if err}<p class="ban" role="alert">{err}</p>{/if}
  <label class="chk">
    <input type="checkbox" bind:checked={ack} />
    <span>J’ai vérifié que {#if expectedXof !== null}<b>{what}</b>{:else}{what}{/if} sont bien arrivés sur le numéro de l’organisation</span>
  </label>
  <Field label="Montant reçu" id="cp-amount" optional error={amountErr} hint="Prérempli avec le montant attendu. À corriger si le montant arrivé est différent (un montant inférieur sera refusé).">
    <input id="cp-amount" type="text" inputmode="numeric" autocomplete="off" bind:value={received} aria-invalid={amountErr ? 'true' : undefined} />
  </Field>
  {#snippet footer()}
    <Button variant="outline" onclick={onclose} disabled={busy}>Annuler</Button>
    <Button onclick={confirm} loading={busy} disabled={!ack}>Confirmer et émettre les billets</Button>
  {/snippet}
</Modal>

<style>
  .chk { display: flex; gap: 12px; align-items: flex-start; margin: 16px 0; cursor: pointer; font-weight: 600; line-height: 1.4; }
  .chk input { width: 22px; height: 22px; margin-top: 1px; flex: none; accent-color: var(--violet); }
  .ban { border: 1.5px solid var(--err); color: var(--err); border-radius: 10px; padding: 10px 12px; font-weight: 700; }
  input[type='text'] { width: 100%; }
</style>
