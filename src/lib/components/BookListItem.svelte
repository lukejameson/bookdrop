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

	function fmtDate(d?: Date | string | null) {
		if (!d) return '';
		if (d instanceof Date) return d.toLocaleDateString();
		return new Date(d).toLocaleDateString();
	}
</script>

<button
	onclick={onClick}
	class="w-full text-left flex items-center gap-3 px-3 py-3 bg-white rounded-lg border border-slate-200 hover:bg-slate-50 hover:shadow-sm transition-all active:scale-[0.99]"
>
	<div class="flex-1 min-w-0">
		<div class="flex items-center gap-2">
			<p class="font-medium text-sm text-slate-800 truncate">{book.title || book.filename}</p>
			{#if book.metadataStatus === 'pending'}
				<span class="shrink-0 text-[10px] bg-amber-100 text-amber-700 font-semibold px-1.5 py-0.5 rounded-full">Processing</span>
			{:else if book.metadataStatus === 'failed'}
				<span class="shrink-0 text-[10px] bg-red-100 text-red-700 font-semibold px-1.5 py-0.5 rounded-full">Failed</span>
			{/if}
		</div>
		<p class="text-xs text-slate-500 truncate mt-0.5">{book.author || 'Unknown author'}</p>
	</div>
	<div class="shrink-0 text-right">
		<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">{book.format?.split('/').pop() || 'unknown'}</span>
		<p class="text-[10px] text-slate-400 mt-1">{fmtSize(book.size)} · {fmtDate(book.uploadedAt)}</p>
	</div>
</button>
