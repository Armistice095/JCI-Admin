<script lang="ts">
  import { page } from '$app/state';
  import Icon from './Icon.svelte';
  import Avatar from './Avatar.svelte';
  import { session } from '$lib/stores/session.svelte';
  import { role } from '$lib/utils/labels';
  import { initials } from '$lib/utils/format';
  import { signOut } from '$lib/auth/auth.svelte';
  import { paymentQueue } from '$lib/stores/paymentQueue.svelte';

  interface NavItem { href: string; label: string; show: boolean; badge?: number | null }
  const items = $derived<NavItem[]>([
    { href: '/', label: 'Tableau de bord', show: session.can('dashboard.view') || session.can('event.read') },
    { href: '/evenements', label: 'Événements', show: session.can('event.read') },
    { href: '/vente-physique', label: 'Vente physique', show: session.can('sale.create') },
    { href: '/paiements-a-verifier', label: 'Paiements à vérifier', show: session.can('payment.verify'), badge: paymentQueue.count },
    { href: '/membres', label: 'Membres', show: session.can('user.manage') }
  ].filter((i) => i.show));

  const isActive = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));

  let menuOpen = $state(false); // menu mobile
  let userOpen = $state(false); // menu utilisateur

  $effect(() => {
    page.url.pathname; // referme les menus à chaque navigation
    menuOpen = false;
    userOpen = false;
  });

  // Pastille des paiements à vérifier : rechargée à chaque navigation (au plus toutes les 20 s) puis chaque minute.
  $effect(() => {
    if (!session.can('payment.verify')) return;
    page.url.pathname;
    void paymentQueue.refresh();
    const t = setInterval(() => { if (!document.hidden) void paymentQueue.refresh(true); }, 60_000);
    return () => clearInterval(t);
  });

  const primaryRole = $derived(role(session.roleCodes[0]).label);
  const logout = () => signOut();
</script>

<header class="tb">
  <div class="bar">
    <a href="/" class="brand" aria-label="JCI Comé Excellence — accueil"><picture>
        <!-- Mode sombre : logo blanc sur fond transparent -->
        <source srcset="/logo-dark.png" media="(prefers-color-scheme: dark)" />
        <img class="logo" src="/logo.png" alt="JCI Comé Excellence" />
      </picture></a>

    <nav class="nl" aria-label="Navigation principale">
      {#each items as i (i.href)}
        <a class="nv" class:on={isActive(i.href)} href={i.href} aria-current={isActive(i.href) ? 'page' : undefined}>{i.label}{#if i.badge}<span class="cnt" aria-hidden="true">{i.badge}</span><span class="vh"> ({i.badge} en attente)</span>{/if}</a>
      {/each}
    </nav>

    <div class="rt">
      <div class="pop">
        <button class="ub" aria-haspopup="menu" aria-expanded={userOpen} onclick={() => (userOpen = !userOpen)}>
          <Avatar text={session.me ? initials(session.me.firstName, session.me.lastName) : ''} />
          <span class="tx"><b>{session.fullName}</b><small>{primaryRole}</small></span>
        </button>
        {#if userOpen}
          <div class="pm" role="menu">
            <button class="mi" role="menuitem" onclick={logout}><Icon name="logout" />Se déconnecter</button>
          </div>
        {/if}
      </div>
      <button class="ib hm" aria-label="Menu" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}><Icon name="menu" /></button>
    </div>
  </div>

  {#if menuOpen}
    <nav class="mp" aria-label="Navigation mobile">
      {#each items as i (i.href)}
        <a class="nv" class:on={isActive(i.href)} href={i.href}>{i.label}{#if i.badge}<span class="cnt" aria-hidden="true">{i.badge}</span><span class="vh"> ({i.badge} en attente)</span>{/if}</a>
      {/each}
    </nav>
  {/if}
</header>

<style>
  .tb { position: sticky; top: 0; z-index: 30; background: var(--card); border-bottom: 1px solid var(--line); }
  .bar { padding: 0 40px; height: 64px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 24px; }
  .brand { justify-self: start; }
  .logo { height: 34px; display: block; background: #fff; border-radius: 6px; padding: 2px 6px; }
  @media (prefers-color-scheme: dark) { .logo { background: none; padding: 0; border-radius: 0; } }
  .nl { display: flex; gap: 4px; align-items: center; }
  .nv { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: var(--radius); color: var(--mut); font: 600 15px var(--font); text-decoration: none; position: relative; }
  .cnt { margin-left: 8px; min-width: 22px; height: 22px; padding: 0 7px; border-radius: 99px; background: var(--err); color: #fff; font: 800 12px var(--font); display: inline-grid; place-items: center; }
  .nv:hover { background: var(--soft); color: var(--ink); }
  .nv.on { color: var(--ink); font-weight: 800; }
  .nv.on::after { content: ''; position: absolute; left: 14px; right: 14px; bottom: -10px; height: 3px; border-radius: 2px; background: var(--ink); }
  .rt { justify-self: end; display: flex; align-items: center; gap: 8px; }
  .pop { position: relative; }
  .ub { display: flex; align-items: center; gap: 10px; border: 0; background: none; color: var(--ink); cursor: pointer; font: inherit; padding: 4px 8px 4px 4px; border-radius: var(--radius); min-height: 44px; }
  .ub:hover { background: var(--soft); }
  .tx b { display: block; font-size: 14px; line-height: 1.2; text-align: left; }
  .tx small { display: block; color: var(--mut); font-size: 12px; line-height: 1.2; text-align: left; }
  .pm { position: absolute; right: 0; top: calc(100% + 8px); min-width: 240px; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 8px; box-shadow: 0 12px 32px rgba(10, 8, 30, 0.15); z-index: 40; }
  .mi { display: flex; gap: 10px; align-items: center; width: 100%; min-height: 44px; padding: 0 12px; border: 0; background: none; color: var(--ink); font: 600 15px var(--font); border-radius: 8px; cursor: pointer; text-align: left; }
  .mi:hover { background: var(--soft); }
  .ib { width: 44px; height: 44px; border-radius: var(--radius); border: 1px solid var(--line); background: none; color: var(--ink); place-items: center; cursor: pointer; }
  .hm, .mp { display: none; }
  @media (max-width: 900px) {
    .bar { padding: 0 16px; height: 60px; gap: 12px; grid-template-columns: 1fr auto; }
    .logo { height: 30px; }
    .nl { display: none; }
    .hm { display: grid; }
    .tx { display: none; }
    .ub { padding: 4px; }
    .mp { display: block; border-top: 1px solid var(--line); padding: 8px 16px 12px; }
    .mp .nv { width: 100%; }
    .mp .nv.on::after { display: none; }
    .mp .nv.on { background: var(--soft); }
  }
</style>
