<script lang="ts">
	import type { InferSelectModel } from 'drizzle-orm';
	import type { books } from '$lib/server/db/schema';
	import CoverImage from '$lib/components/CoverImage.svelte';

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

	function fmtDate(d?: Date | string | null) {
		if (!d) return '';
		if (d instanceof Date) return d.toLocaleDateString();
		return new Date(d).toLocaleDateString();
	}
</script>

<button
	onclick={onClick}
	class="w-full text-left bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md transition-shadow active:scale-[0.98]"
>
	<div class="aspect-[2/3] bg-slate-100 relative">
		<CoverImage src={book.coverUrl} alt={book.title || book.filename} />
		{#if book.metadataStatus === 'pending'}
			<span class="absolute top-2 right-2 bg-amber-100 text-amber-700 text-[10px] font-semibold px-2 py-0.5 rounded-full">Processing</span>
		{:else if book.metadataStatus === 'failed'}
			<span class="absolute top-2 right-2 bg-red-100 text-red-700 text-[10px] font-semibold px-2 py-0.5 rounded-full">Failed</span>
		{/if}
		{#if (book as any)._metadata?.binding}
			<span class="absolute bottom-2 left-2 bg-slate-800/80 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full backdrop-blur-sm">{(book as any)._metadata.binding}</span>
		{/if}
	</div>
	<div class="p-3">
		<p class="font-medium text-sm text-slate-800 truncate">{book.title || book.filename}</p>
		<p class="text-xs text-slate-500 truncate">{book.author || 'Unknown author'}</p>
		<div class="flex items-center justify-between mt-2">
			<div class="flex items-center gap-1">
				<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">{book.format?.split('/').pop() || 'unknown'}</span>
				{#if (book as any)._metadata?.rating}
					<span class="text-[10px] bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded">★ {(book as any)._metadata.rating}</span>
				{/if}
			</div>
			<span class="text-[10px] text-slate-400">{fmtSize(book.size)} · {fmtDate(book.uploadedAt)}</span>
		</div>
	</div>
</button>
