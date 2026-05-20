<script lang="ts">
	import type { ZLibraryBook } from '$lib/server/zlibrary';

	let {
		book,
		onClick,
		onQuickDownload
	}: {
		book: ZLibraryBook;
		onClick: () => void;
		onQuickDownload: (e: Event) => void;
	} = $props();
</script>

<div
	onclick={onClick}
	role="button"
	tabindex="0"
	onkeydown={(e) => e.key === 'Enter' && onClick()}
	class="w-full text-left bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md transition-shadow active:scale-[0.98] cursor-pointer"
>
	<div class="aspect-[2/3] bg-slate-100 relative">
		{#if book.cover}
			<img src={book.cover} alt={book.name} class="w-full h-full object-cover" loading="lazy" />
		{:else}
			<div class="w-full h-full flex flex-col items-center justify-center text-slate-400 p-4 text-center">
				<svg class="w-10 h-10 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
				</svg>
				<span class="text-xs truncate max-w-full">{book.name}</span>
			</div>
		{/if}
		<button
			onclick={onQuickDownload}
			class="absolute top-2 right-2 bg-cyan-600 text-white p-2 rounded-full shadow-sm hover:bg-cyan-700 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
			title="Quick download"
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
			</svg>
		</button>
	</div>
	<div class="p-3">
		<p class="font-medium text-sm text-slate-800 truncate">{book.name}</p>
		<p class="text-xs text-slate-500 truncate">{book.authors.join(', ') || 'Unknown author'}</p>
		<div class="flex items-center justify-between mt-2">
			<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">{book.extension || 'unknown'}</span>
			<span class="text-[10px] text-slate-400">{book.size || ''}</span>
		</div>
	</div>
</div>
