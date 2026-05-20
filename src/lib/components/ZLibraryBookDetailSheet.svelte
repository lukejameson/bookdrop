<script lang="ts">
	import type { ZLibraryBookDetail } from '$lib/server/zlibrary';

	let {
		book,
		open = $bindable(false),
		onDownload
	}: {
		book: ZLibraryBookDetail | null;
		open: boolean;
		onDownload: () => void;
	} = $props();

	let downloading = $state(false);

	function close() {
		open = false;
	}

	async function handleDownload() {
		downloading = true;
		await onDownload();
		downloading = false;
	}
</script>

{#if open && book}
	<div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onclick={close} role="presentation">
		<div
			class="w-full sm:w-[28rem] bg-white sm:rounded-xl rounded-t-xl shadow-xl max-h-[85vh] overflow-y-auto"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="p-5 pb-safe space-y-4">
				<div class="flex gap-4">
					{#if book.cover}
						<img src={book.cover} alt="cover" class="w-24 h-36 object-cover rounded-lg shadow-sm flex-shrink-0" />
					{:else}
						<div class="w-24 h-36 bg-slate-100 rounded-lg flex items-center justify-center flex-shrink-0">
							<svg class="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
							</svg>
						</div>
					{/if}
					<div class="min-w-0">
						<h3 class="font-semibold text-slate-800 leading-tight">{book.name}</h3>
						<p class="text-sm text-slate-500 mt-0.5">{book.authors.join(', ') || 'Unknown author'}</p>
						<div class="flex flex-wrap gap-1.5 mt-2">
							<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">{book.extension || 'unknown'}</span>
							<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{book.size || ''}</span>
							{#if book.year}
								<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{book.year}</span>
							{/if}
							{#if book.language}
								<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{book.language}</span>
							{/if}
							{#if book.isbn}
								<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">ISBN: {book.isbn}</span>
							{/if}
						</div>
					</div>
				</div>

				{#if book.description}
					<p class="text-sm text-slate-600 leading-relaxed">{book.description}</p>
				{/if}

				{#if book.publisher}
					<p class="text-xs text-slate-500"><span class="font-medium">Publisher:</span> {book.publisher}</p>
				{/if}
				{#if book.categories}
					<p class="text-xs text-slate-500"><span class="font-medium">Categories:</span> {book.categories}</p>
				{/if}

				<div class="flex gap-2 pt-2">
					<button
						onclick={handleDownload}
						disabled={downloading}
						class="flex-1 py-2 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:opacity-50"
					>
						{downloading ? 'Downloading...' : 'Download to library'}
					</button>
					<button
						onclick={close}
						class="flex-1 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
					>
						Close
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}
