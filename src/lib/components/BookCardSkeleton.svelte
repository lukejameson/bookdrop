<script lang="ts">
	let {
		variant = 'compact',
		count = 1
	}: {
		variant?: 'compact' | 'standard';
		count?: number;
	} = $props();
</script>

{#each Array(count) as _}
	{#if variant === 'compact'}
		<div class="flex-shrink-0 w-28 rounded-lg border border-slate-200 overflow-hidden bg-white">
			<div class="h-40 bg-slate-200 animate-pulse"></div>
			<div class="p-2 space-y-1.5">
				<div class="h-3 bg-slate-200 rounded animate-pulse"></div>
				<div class="h-3 bg-slate-200 rounded animate-pulse w-4/5"></div>
				<div class="h-2.5 bg-slate-200 rounded animate-pulse w-1/2"></div>
			</div>
		</div>
	{:else}
		<div class="text-left bg-white rounded-xl border border-slate-200 overflow-hidden">
			<div class="aspect-[2/3] bg-slate-200 animate-pulse"></div>
			<div class="p-3 space-y-2">
				<div class="h-4 bg-slate-200 rounded animate-pulse"></div>
				<div class="h-3 bg-slate-200 rounded animate-pulse w-3/4"></div>
				<div class="h-3 bg-slate-200 rounded animate-pulse w-1/2"></div>
			</div>
		</div>
	{/if}
{/each}
