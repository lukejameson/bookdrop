<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { trpc } from '$lib/trpc';
	import { goto } from '$app/navigation';

	let open = $state(false);
	let items = $state<any[]>([]);
	let remaining = $state(25);
	let loading = $state(false);
	let pollInterval: ReturnType<typeof setInterval> | null = null;
	let dropdownRef = $state<HTMLDivElement | null>(null);

	const activeCount = $derived(
		items.filter((i) => i.status === 'pending' || i.status === 'downloading').length
	);

	async function load() {
		loading = true;
		try {
			const res = await trpc.discovery.listQueue.query({ limit: 20 });
			items = res.items;
			remaining = res.remaining;
		} catch (err) {
			console.error('Download indicator load failed:', err);
		} finally {
			loading = false;
		}
	}

	async function cancel(id: string, e: Event) {
		e.stopPropagation();
		try {
			await trpc.discovery.cancelDownload.mutate({ id });
			await load();
		} catch (err) {
			console.error('Cancel failed:', err);
		}
	}

	function statusColor(status: string): string {
		switch (status) {
			case 'completed': return 'text-green-600';
			case 'downloading': return 'text-blue-600';
			case 'pending': return 'text-amber-600';
			case 'failed': return 'text-red-600';
			case 'cancelled': return 'text-slate-400';
			default: return 'text-slate-500';
		}
	}

	function statusDot(status: string): string {
		switch (status) {
			case 'completed': return 'bg-green-500';
			case 'downloading': return 'bg-blue-500';
			case 'pending': return 'bg-amber-500';
			case 'failed': return 'bg-red-500';
			case 'cancelled': return 'bg-slate-300';
			default: return 'bg-slate-300';
		}
	}

	function handleClickOutside(e: MouseEvent) {
		if (dropdownRef && !dropdownRef.contains(e.target as Node)) {
			open = false;
		}
	}

	onMount(() => {
		load();
		pollInterval = setInterval(load, 5000);
		document.addEventListener('click', handleClickOutside);
		return () => {
			if (pollInterval) clearInterval(pollInterval);
			document.removeEventListener('click', handleClickOutside);
		};
	});
</script>

<div class="relative" bind:this={dropdownRef}>
	<button
		onclick={() => open = !open}
		class="relative p-2 rounded-lg text-slate-500 hover:text-cyan-700 hover:bg-cyan-50 transition-colors"
		aria-label="Downloads"
		title="Downloads"
	>
		<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
		</svg>
		{#if activeCount > 0}
			<span class="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center px-1 rounded-full bg-red-500 text-white text-[10px] font-bold">
				{activeCount}
			</span>
		{/if}
	</button>

	{#if open}
		<div class="absolute right-0 top-full mt-2 w-80 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
			<div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
				<h3 class="text-sm font-semibold text-slate-700">Downloads</h3>
				<div class="flex items-center gap-2">
					<span class="text-xs text-slate-400">{remaining}/25</span>
					{#if loading}
						<svg class="w-3 h-3 animate-spin text-slate-400" fill="none" viewBox="0 0 24 24">
							<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
							<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
						</svg>
					{/if}
				</div>
			</div>

			{#if items.length === 0}
				<div class="px-4 py-6 text-center text-sm text-slate-400">
					<svg class="w-8 h-8 mx-auto mb-2 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
					</svg>
					No downloads yet
				</div>
			{:else}
				<div class="max-h-80 overflow-y-auto divide-y divide-slate-50">
					{#each items as item}
						<div class="px-4 py-2.5 hover:bg-slate-50 transition-colors">
							<div class="flex items-start gap-2">
								<div class="mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 {statusDot(item.status)}">
									{#if item.status === 'downloading'}
										<span class="absolute w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping opacity-75"></span>
									{/if}
								</div>
								<div class="flex-1 min-w-0">
									<p class="text-xs font-medium text-slate-700 truncate">{item.title || 'Untitled'}</p>
									<div class="flex items-center gap-1.5 text-[10px] text-slate-400">
										<span class={statusColor(item.status)}>{item.status}</span>
										{#if item.selectedFormat}
											<span>· {item.selectedFormat.toUpperCase()}</span>
										{/if}
									</div>
									{#if item.status === 'downloading' || item.status === 'pending'}
										<div class="mt-1 w-full h-1 bg-slate-100 rounded-full overflow-hidden">
											<div class="h-full bg-cyan-500 rounded-full transition-all duration-500" style="width: {item.progress}%"></div>
										</div>
									{/if}
									{#if item.error}
										<p class="text-[10px] text-red-500 truncate">{item.error}</p>
									{/if}
								</div>
								{#if item.status === 'pending' || item.status === 'downloading'}
									<button
										onclick={(e) => cancel(item.id, e)}
										class="text-[10px] text-slate-400 hover:text-red-600 px-1 py-0.5 rounded hover:bg-red-50 flex-shrink-0"
										aria-label="Cancel download"
									>
										Cancel
									</button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}

			<div class="px-4 py-2 border-t border-slate-100 bg-slate-50">
				<button
					onclick={() => { open = false; goto('/discover'); }}
					class="w-full text-xs text-cyan-700 font-medium hover:text-cyan-800 text-center"
				>
					Discover more books →
				</button>
			</div>
		</div>
	{/if}
</div>
