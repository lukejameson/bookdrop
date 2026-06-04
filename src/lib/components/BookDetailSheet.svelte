<script lang="ts">
	import type { InferSelectModel } from 'drizzle-orm';
	import type { books } from '$lib/server/db/schema';
	import CoverImage from '$lib/components/CoverImage.svelte';
	import { trpc } from '$lib/trpc';

	let {
		book,
		open = $bindable(false),
		onDelete,
		onRefresh,
		onUpdate
	}: {
		book: InferSelectModel<typeof books> | null;
		open: boolean;
		onDelete: () => void;
		onRefresh: () => void;
		onUpdate: (data: { title?: string; author?: string; description?: string; isbn?: string; coverUrl?: string }) => void;
	} = $props();

	let deleting = $state(false);
	let showDeleteConfirm = $state(false);
	let refreshing = $state(false);
	let editing = $state(false);
	let saving = $state(false);
	let pricesLoading = $state(false);
	let prices = $state<Array<{ merchant: string; condition: string; price: string; shipping?: string; total: string; link: string }>>([]);

	async function loadPrices() {
		const isbn = (book as any)?._metadata?.isbn13 || (book as any)?._metadata?.isbn10 || book?.isbn;
		if (!isbn) {
			prices = [];
			return;
		}
		pricesLoading = true;
		try {
			const res = await trpc.discovery.getBookPrices.query({ isbn });
			prices = res.items;
		} catch (err: any) {
			console.warn('[BookDetailSheet] price fetch failed:', err.message);
			prices = [];
		} finally {
			pricesLoading = false;
		}
	}

	$effect(() => {
		if (open && book) {
			loadPrices();
		}
	});

	let editTitle = $state('');
	let editAuthor = $state('');
	let editDescription = $state('');
	let editIsbn = $state('');
	let editCoverUrl = $state('');

	function startEdit() {
		editTitle = book?.title ?? '';
		editAuthor = book?.author ?? '';
		editDescription = book?.description ?? '';
		editIsbn = book?.isbn ?? '';
		editCoverUrl = book?.coverUrl ?? '';
		editing = true;
	}

	function cancelEdit() {
		editing = false;
	}

	async function saveEdit() {
		saving = true;
		await onUpdate({
			title: editTitle,
			author: editAuthor,
			description: editDescription,
			isbn: editIsbn,
			coverUrl: editCoverUrl
		});
		saving = false;
		editing = false;
	}

	function promptDelete() {
		showDeleteConfirm = true;
	}

	function cancelDelete() {
		showDeleteConfirm = false;
	}

	async function handleDelete() {
		deleting = true;
		await onDelete();
		deleting = false;
		showDeleteConfirm = false;
		open = false;
	}

	async function handleRefresh() {
		refreshing = true;
		await onRefresh();
		refreshing = false;
	}

	function fmtSize(bytes?: number | null) {
		if (!bytes) return '';
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function fmtFormat(fmt?: string | null) {
		if (!fmt) return 'unknown';
		const parts = fmt.split('/');
		return parts[parts.length - 1];
	}
</script>

{#if open && book}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onclick={() => open = false} onkeydown={(e) => e.key === 'Escape' && (open = false)} role="dialog" aria-modal="true" tabindex="-1">
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="w-full sm:w-[28rem] bg-white sm:rounded-xl rounded-t-xl shadow-xl max-h-[85vh] overflow-y-auto"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="p-5 pb-safe space-y-4">
				{#if editing}
					<!-- Edit Mode -->
					<div class="flex gap-4">
						<div class="w-20 h-28 rounded-lg shadow-sm flex-shrink-0 overflow-hidden">
							<CoverImage src={editCoverUrl || book.coverUrl} alt={editTitle || book.filename} />
						</div>
						<div class="flex-1 space-y-3">
							<div>
								<label for="edit-title" class="block text-xs font-medium text-slate-500 mb-1">Title</label>
								<input
									id="edit-title"
									bind:value={editTitle}
									placeholder="Book title"
									class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
								/>
							</div>
							<div>
								<label for="edit-author" class="block text-xs font-medium text-slate-500 mb-1">Author</label>
								<input
									id="edit-author"
									bind:value={editAuthor}
									placeholder="Author"
									class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
								/>
							</div>
						</div>
					</div>

					<div class="space-y-3">
						<div>
							<label for="edit-isbn" class="block text-xs font-medium text-slate-500 mb-1">ISBN</label>
							<input
								id="edit-isbn"
								bind:value={editIsbn}
								placeholder="ISBN"
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
							/>
						</div>
						<div>
							<label for="edit-cover" class="block text-xs font-medium text-slate-500 mb-1">Cover URL</label>
							<input
								id="edit-cover"
								bind:value={editCoverUrl}
								placeholder="https://..."
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
							/>
						</div>
						<div>
							<label for="edit-desc" class="block text-xs font-medium text-slate-500 mb-1">Description</label>
							<textarea
								id="edit-desc"
								bind:value={editDescription}
								placeholder="Description..."
								rows="4"
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 resize-none"
							></textarea>
						</div>
					</div>

					<div class="flex gap-2 pt-2">
						<button
							onclick={cancelEdit}
							class="flex-1 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
						>
							Cancel
						</button>
						<button
							onclick={saveEdit}
							disabled={saving}
							class="flex-1 py-2 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:opacity-50"
						>
							{saving ? 'Saving...' : 'Save'}
						</button>
					</div>
				{:else if showDeleteConfirm}
					<!-- Delete Confirmation -->
					<div class="text-center space-y-4 py-4">
						<div class="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto">
							<svg class="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
							</svg>
						</div>
						<div>
							<h3 class="font-semibold text-slate-800">Delete this book?</h3>
							<p class="text-sm text-slate-500 mt-1">This will remove the book from your library and delete the file. This action cannot be undone.</p>
						</div>
						<div class="flex gap-2">
							<button
								onclick={cancelDelete}
								class="flex-1 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
							>
								Cancel
							</button>
							<button
								onclick={handleDelete}
								disabled={deleting}
								class="flex-1 py-2.5 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
							>
								{deleting ? 'Deleting...' : 'Delete'}
							</button>
						</div>
					</div>
				{:else}
					<!-- View Mode -->
					<div class="flex gap-4">
						<div class="w-24 h-36 rounded-lg shadow-sm flex-shrink-0 overflow-hidden">
							<CoverImage src={book.coverUrl} alt={book.title || book.filename} />
						</div>
						<div class="min-w-0">
							<h3 class="font-semibold text-slate-800 leading-tight">{book.title || book.filename}</h3>
							<p class="text-sm text-slate-500 mt-0.5">{book.author || 'Unknown author'}</p>
							<div class="flex flex-wrap gap-1.5 mt-2">
								<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">{fmtFormat(book.format)}</span>
								<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{fmtSize(book.size)}</span>
								{#if book.isbn}
									<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">ISBN: {book.isbn}</span>
								{/if}
								{#if (book as any)._metadata?.binding}
									<span class="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">{(book as any)._metadata.binding}</span>
								{/if}
								{#if (book as any)._metadata?.rating}
									<span class="text-[10px] bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded">★ {(book as any)._metadata.rating}</span>
								{/if}
							</div>
						</div>
					</div>

					{#if (book as any)._metadata}
						{@const meta = (book as any)._metadata}
						<div class="grid grid-cols-2 gap-2 text-xs text-slate-500 bg-slate-50 rounded-lg p-3">
							{#if meta.edition}<div><span class="text-slate-400">Edition:</span> {meta.edition}</div>{/if}
							{#if meta.pageCount}<div><span class="text-slate-400">Pages:</span> {meta.pageCount}</div>{/if}
							{#if meta.publishDate}<div><span class="text-slate-400">Published:</span> {meta.publishDate}</div>{/if}
							{#if meta.language}<div><span class="text-slate-400">Language:</span> {meta.language.toUpperCase()}</div>{/if}
							{#if meta.deweyDecimal}<div><span class="text-slate-400">Dewey:</span> {meta.deweyDecimal}</div>{/if}
							{#if meta.dimensions}<div><span class="text-slate-400">Dimensions:</span> {meta.dimensions}</div>{/if}
							{#if meta.msrp}<div><span class="text-slate-400">MSRP:</span> ${meta.msrp}</div>{/if}
							{#if meta.ratingsCount}<div><span class="text-slate-400">Ratings:</span> {meta.ratingsCount}</div>{/if}
						</div>
					{/if}

					{#if prices.length > 0}
						<div>
							<h4 class="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Buy It</h4>
							<div class="space-y-1.5">
								{#each prices.slice(0, 3) as price}
									<a href={price.link} target="_blank" rel="noopener noreferrer"
										class="flex items-center justify-between p-2 rounded-lg border border-slate-200 hover:border-cyan-300 hover:bg-cyan-50 transition-colors"
									>
										<div class="flex items-center gap-2">
											<span class="text-xs font-medium text-slate-700">{price.merchant}</span>
											<span class="text-[10px] text-slate-400">{price.condition}</span>
										</div>
										<div class="text-right">
											<p class="text-xs font-semibold text-slate-800">{price.total}</p>
											{#if price.shipping}
												<p class="text-[10px] text-slate-400">+ {price.shipping} shipping</p>
											{/if}
										</div>
									</a>
								{/each}
							</div>
						</div>
					{:else if pricesLoading}
						<div class="flex items-center gap-2 text-xs text-slate-400">
							<svg class="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
								<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
								<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
							</svg>
							Loading prices...
						</div>
					{/if}

					{#if book.description}
						<p class="text-sm text-slate-600 leading-relaxed">{book.description}</p>
					{/if}

					<!-- Primary Action -->
					{#if book.storedPath}
						<a
							href="/api/download/{book.id}"
							class="block w-full py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-medium text-center hover:bg-cyan-700 transition-colors"
							download={book.filename}
						>
							<svg class="w-4 h-4 inline-block mr-1.5 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
							</svg>
							Download
						</a>
					{/if}

					<div class="flex gap-2 pt-2">
						<button
							onclick={startEdit}
							class="flex-1 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
						>
							Edit
						</button>
						<button
							onclick={handleRefresh}
							disabled={refreshing}
							class="flex-1 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
						>
							{refreshing ? 'Refreshing...' : 'Refresh metadata'}
						</button>
					</div>

					<div class="pt-1">
						<button
							onclick={promptDelete}
							class="w-full py-2 text-sm text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
						>
							Delete book
						</button>
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}
