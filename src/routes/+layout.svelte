<script lang="ts">
  import { goto } from '$app/navigation';
  import { browser } from '$app/environment';
  import '../app.css';
  import DownloadIndicator from '$lib/components/DownloadIndicator.svelte';
  import NavMenuDropdown from '$lib/components/NavMenuDropdown.svelte';
  import UrlImportModal from '$lib/components/UrlImportModal.svelte';
  import { trpc } from '$lib/trpc';

  let { children, data } = $props();

  let toast = $state('');
  let toastTimeout: ReturnType<typeof setTimeout> | null = null;
  let urlModalOpen = $state(false);

  function showToast(msg: string) {
    toast = msg;
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast = '', 4000);
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    await goto('/login');
  }

  async function handleImportUrl(url: string) {
    try {
      await trpc.book.importUrl.mutate({ url });
      showToast('Import started. Check your library for progress.');
    } catch (err: any) {
      showToast(err.message || 'Failed to import URL');
    }
  }

  async function handleScanFolder() {
    try {
      await trpc.book.scanFolder.mutate();
      showToast('Folder scan started. Check your library for progress.');
    } catch (err: any) {
      showToast(err.message || 'Failed to start scan');
    }
  }

  if (browser) {
    navigator.serviceWorker.register('/service-worker.js');
    window.addEventListener('bookdrop-toast', ((e: CustomEvent) => showToast(e.detail)) as EventListener);
  }
</script>

{#if data.user}
  <header class="sticky top-0 z-40 bg-white/80 backdrop-blur border-b border-slate-200">
    <div class="pt-safe">
      <div class="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
        <div class="flex items-center gap-5">
          <a href="/" class="text-lg font-bold text-cyan-700">BookDrop</a>
          <a href="/library" class="text-sm font-medium text-slate-600 hover:text-cyan-700">Library</a>
          <a href="/discover" class="text-sm font-medium text-slate-600 hover:text-cyan-700">Discover</a>
        </div>
        <div class="flex items-center gap-3">
          <DownloadIndicator />
          <NavMenuDropdown onImportUrl={() => urlModalOpen = true} onScanFolder={handleScanFolder} />
          <span class="text-sm text-slate-500 hidden sm:inline">{data.user.username}</span>
          <button onclick={logout} class="text-sm text-slate-600 hover:text-cyan-700 font-medium">Sign out</button>
        </div>
      </div>
    </div>
  </header>
{/if}

{#if toast}
  <div class="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg bg-slate-800 text-white text-sm font-medium shadow-lg animate-fade-in-down">
    {toast}
  </div>
{/if}

<main class="max-w-6xl mx-auto px-4 py-4 pb-safe">
  {@render children()}
</main>

<UrlImportModal bind:open={urlModalOpen} onSubmit={handleImportUrl} />
