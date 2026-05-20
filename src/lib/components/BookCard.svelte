<script lang="ts">
	import type { InferSelectModel } from 'drizzle-orm';
	import type { books } from '$lib/server/db/schema';

	let {
		book,
		onClick
	}: {
		book: InferSelectModel<typeof books>;
		onClick: () => void;
	} = $props();

	function fmtSize(bytes?: number | null) {
		if (!bytes) return '';
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function fmtDate(iso?: string | null) {
		if (!iso) return '';
		return new Date(iso).toLocaleDateString();
	}
</script>

<button
	onclick={onClick}
	class="w-full text-left bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md transition-shadow active:scale-[0.98]"
>
	<div class="aspect-[2/3] bg-slate-100 relative">
		{#if book.coverUrl}
			<img src={book.coverUrl} alt={book.title || book.filename} class="w-full h-full object-cover" loading="lazy" />
		{:else}
			<div class="w-full h-full flex flex-col items-center justify-center text-slate-400 p-4 text-center">
				<svg class="w-10 h-10 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
				</svg>
				<span class="text-xs truncate max-w-full">{book.filename}</span>
			</div>
		{/if}
		{#if book.metadataStatus === 'pending'}
			<span class="absolute top-2 right-2 bg-amber-100 text-amber-700 text-[10px] font-semibold px-2 py-0.5 rounded-full">Processing</span>
		{:else if book.metadataStatus === 'failed'}
			<span class="absolute top-2 right-2 bg-red-100 text-red-700 text-[10px] font-semibold px-2 py-0.5 rounded-full">Failed</span>
		{/if}
	</div>
	<div class="p-3">
		<p class="font-medium text-sm text-slate-800 truncate">{book.title || book.filename}</p>
		<p class="text-xs text-slate-500 truncate">{book.author || 'Unknown author'}</p>
		<div class="flex items-center justify-between mt-2">
			<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">{book.format?.split('/').pop() || 'unknown'}</span>
			<span class="text-[10px] text-slate-400">{fmtSize(book.size)} · {fmtDate(book.uploadedAt)}</span>
		</div>
	</div>
</button>
