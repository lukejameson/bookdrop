<script lang="ts">
  import { goto } from '$app/navigation';
  import { browser } from '$app/environment';
  import '../app.css';
  let { children, data } = $props();

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    await goto('/login');
  }

  if (browser && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js');
  }
</script>

{#if data.user}
  <header class="sticky top-0 z-40 bg-white/80 backdrop-blur border-b border-slate-200">
    <div class="pt-safe">
      <div class="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
        <a href="/" class="text-lg font-bold text-cyan-700">BookDrop</a>
        <div class="flex items-center gap-3">
          <span class="text-sm text-slate-500 hidden sm:inline">{data.user.username}</span>
          <button onclick={logout} class="text-sm text-slate-600 hover:text-cyan-700 font-medium">Sign out</button>
        </div>
      </div>
    </div>
  </header>
{/if}

<main class="max-w-6xl mx-auto px-4 py-4 pb-safe">
  {@render children()}
</main>
