<script lang="ts">
  import { untrack } from 'svelte';
  import Button from './Button.svelte';
  import Field from './Field.svelte';
  import Modal from './Modal.svelte';
  import { api, unwrap, type Schemas } from '$lib/api/client';
  import { ApiError } from '$lib/api/errors';

  interface Props {
    open: boolean;
    paymentId: string;
    onclose: () => void;
    ondone: (r: Schemas['ManualPaymentRejected']) => void;
    onstale: () => void;
  }
  let { open, paymentId, onclose, ondone, onstale }: Props = $props();

  const QUICK = ['Aucun dépôt reçu de ce numéro', 'Montant insuffisant', 'Dépôt sur un autre numéro'];

  let reason = $state('');
  let cancelOrder = $state(false);
  let busy = $state(false);
  let err = $state('');
  let reasonErr = $state('');

  $effect(() => {
    if (!open) return;
    untrack(() => { reason = ''; cancelOrder = false; err = ''; reasonErr = ''; busy = false; });
  });

  async function reject() {
    if (busy) return;
    err = ''; reasonErr = '';
    const r = reason.trim();
    if (r.length < 3) { reasonErr = 'Indiquez un motif (3 caractères minimum). Il sera lu par le client.'; return; }
    if (r.length > 500) { reasonErr = '500 caractères maximum.'; return; }
    busy = true;
    try {
      ondone(await unwrap<Schemas['ManualPaymentRejected']>(
        api.POST('/manual-payments/{paymentId}/reject', { params: { path: { paymentId } }, body: { reason: r, cancelOrder } })
      ));
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 422) reasonErr = e.fields.reason ?? '';
        if (!reasonErr) err = e.message;
        if (e.status === 409) onstale();
      } else err = 'Une erreur est survenue. Réessayez.';
    } finally {
      busy = false;
    }
  }
</script>

<Modal {open} title="Rejeter ce paiement" {onclose}>
  <p class="warn"><b>Le motif sera lu par le client</b> sur sa page de suivi. Écrivez-le clairement et poliment.</p>
  {#if err}<p class="ban" role="alert">{err}</p>{/if}
  <div class="quick" role="group" aria-label="Motifs rapides">
    {#each QUICK as q (q)}
      <button type="button" class="qk" aria-pressed={reason === q} onclick={() => { reason = q; reasonErr = ''; }}>{q}</button>
    {/each}
  </div>
  <Field label="Motif du rejet (visible du client)" id="rj-reason" required error={reasonErr} hint="Entre 3 et 500 caractères.">
    <textarea id="rj-reason" rows="3" maxlength="500" bind:value={reason} aria-invalid={reasonErr ? 'true' : undefined}></textarea>
  </Field>
  <label class="chk">
    <input type="checkbox" bind:checked={cancelOrder} />
    <span>Annuler la commande et libérer les places<small>Laissez décoché pour que le client puisse renvoyer une preuve.</small></span>
  </label>
  {#snippet footer()}
    <Button variant="outline" onclick={onclose} disabled={busy}>Annuler</Button>
    <Button variant="danger" onclick={reject} loading={busy}>Rejeter le paiement</Button>
  {/snippet}
</Modal>

<style>
  .warn { background: color-mix(in srgb, var(--wait) 14%, transparent); border-radius: 10px; padding: 10px 12px; font-size: 14px; margin: 0 0 14px; }
  .ban { border: 1.5px solid var(--err); color: var(--err); border-radius: 10px; padding: 10px 12px; font-weight: 700; }
  .quick { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
  .qk { min-height: 40px; padding: 0 14px; border-radius: 99px; border: 1.5px solid var(--line); background: none; color: var(--ink); font: 600 14px var(--font); cursor: pointer; }
  .qk[aria-pressed='true'] { border-color: var(--violet); background: color-mix(in srgb, var(--violet) 12%, transparent); }
  textarea { width: 100%; }
  .chk { display: flex; gap: 12px; align-items: flex-start; cursor: pointer; font-weight: 600; }
  .chk input { width: 22px; height: 22px; flex: none; margin-top: 1px; accent-color: var(--violet); }
  .chk small { display: block; color: var(--mut); font-weight: 500; font-size: 13px; margin-top: 2px; }
</style>
