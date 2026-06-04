<script lang="ts">
	import CoverImage from '$lib/components/CoverImage.svelte';
	import { trpc } from '$lib/trpc';
	import type { DiscoveryBook, DiscoveryEdition, DiscoveryPrice } from '$lib/server/discovery/types';
	import type { AnnaSearchResult } from '$lib/server/discovery/annas-search';

	let {
		open = $bindable(false),
		book,
		onQueued
	}: {
		open: boolean;
		book: DiscoveryBook | null;
		onQueued: (title: string) => void;
	} = $props();

	let selectedEdition = $state<DiscoveryEdition | null>(null);
	let formatsLoading = $state(false);
	let formats = $state<AnnaSearchResult[]>([]);
	let formatsError = $state('');
	let selectedFormat = $state('');
	let pricesLoading = $state(false);
	let prices = $state<DiscoveryPrice[]>([]);

	function activeIsbn(): string | undefined {
		return selectedEdition?.isbn ?? book?.isbn ?? undefined;
	}

	function activeCoverUrl(): string | undefined {
		return selectedEdition?.coverUrl ?? book?.coverUrl ?? undefined;
	}

	function activeCoverFallback(): string | undefined {
		return selectedEdition?.coverFallbackUrl ?? book?.coverFallbackUrl ?? undefined;
	}

	function activeCoverAlt(): string | undefined {
		return selectedEdition?.coverAltUrl ?? book?.coverAltUrl ?? undefined;
	}

	async function fetchFormats() {
		const isbn = activeIsbn();
		const title = book?.title;
		const author = book?.author;
		if (!isbn) {
			formatsError = "This edition has no ISBN — cannot search Anna's Archive";
			formatsLoading = false;
			return;
		}
		const res = await trpc.discovery.getFormats.query({ isbn, title, author });
		formats = res.items;
		const epub = formats.find((f) => f.extension === 'epub');
		selectedFormat = epub?.md5 || formats[0]?.md5 || '';
	}

	async function fetchPrices() {
		const isbn = activeIsbn();
		if (!isbn) return;
		pricesLoading = true;
		try {
			const res = await trpc.discovery.getBookPrices.query({ isbn });
			prices = res.items;
		} catch (err: any) {
			console.warn('[prices] fetch failed:', err.message);
		} finally {
			pricesLoading = false;
		}
	}

	export async function loadFormats() {
		selectedEdition = null;
		formatsLoading = true;
		formatsError = '';
		formats = [];
		selectedFormat = '';
		prices = [];
		try {
			if (!book?.isbn && (!book?.editions || book.editions.length === 0)) {
				formatsError = "This book has no ISBN and no alternate editions — cannot search Anna's Archive";
				formatsLoading = false;
				return;
			}
			await fetchFormats();
			await fetchPrices();
		} catch (err: any) {
			formatsError = err.message || 'Failed to fetch formats';
		} finally {
			formatsLoading = false;
		}
	}

	async function switchEdition(edition: DiscoveryEdition) {
		selectedEdition = edition;
		formatsLoading = true;
		formatsError = '';
		formats = [];
		selectedFormat = '';
		prices = [];
		try {
			await fetchFormats();
			await fetchPrices();
		} catch (err: any) {
			formatsError = err.message || 'Failed to fetch formats';
		} finally {
			formatsLoading = false;
		}
	}

	async function queueDownload() {
		if (!book || !selectedFormat) return;
		const fmt = formats.find((f) => f.md5 === selectedFormat);
		if (!fmt) return;

		const isbn = activeIsbn() || '';
		const coverUrl = activeCoverUrl();

		try {
			await trpc.discovery.queueDownload.mutate({
				isbn,
				md5: fmt.md5,
				title: book.title,
				author: book.author,
				coverUrl: coverUrl || undefined,
				description: book.description,
				selectedFormat: fmt.extension || undefined
			});
			open = false;
			onQueued(book.title);
		} catch (err: any) {
			formatsError = err.message || 'Failed to queue download';
		}
	}

	function close() {
		open = false;
	}

	function getBindingColor(binding?: string): string {
		switch (binding?.toLowerCase()) {
			case 'hardcover': return 'bg-amber-100 text-amber-700';
			case 'paperback': return 'bg-blue-100 text-blue-700';
			case 'ebook': return 'bg-purple-100 text-purple-700';
			case 'audiobook': return 'bg-green-100 text-green-700';
			default: return 'bg-slate-100 text-slate-600';
		}
	}
</script>

{#if open && book}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions a11y_no_noninteractive_element_interactions -->
	<div
		class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
		onclick={close}
		role="presentation"
	>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] overflow-hidden flex flex-col"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
				<h2 class="font-semibold text-slate-800">Select Format</h2>
				<button onclick={close} class="text-slate-400 hover:text-slate-600" aria-label="Close">
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<div class="p-5 overflow-y-auto space-y-4">
				<!-- Book header with metadata -->
				{#if activeCoverUrl()}
					<div class="flex gap-4">
						<div class="w-20 h-28 rounded-lg shadow-sm flex-shrink-0 overflow-hidden">
							<CoverImage src={activeCoverUrl()} fallbackSrc={activeCoverFallback()} altSrc={activeCoverAlt()} alt={book.title} />
						</div>
						<div class="flex-1 min-w-0">
							<h3 class="font-semibold text-slate-800">{book.title}</h3>
							{#if book.author}
								<p class="text-sm text-slate-500">{book.author}</p>
							{/if}
							<div class="flex flex-wrap gap-1.5 mt-2">
								{#if book.binding}
									<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full {getBindingColor(book.binding)}">{book.binding}</span>
								{/if}
								{#if book.edition}
									<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{book.edition}</span>
								{/if}
								{#if book.rating}
									<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700">★ {book.rating.toFixed(1)}</span>
								{/if}
							</div>
							<div class="flex flex-wrap gap-x-3 text-xs text-slate-400 mt-1.5">
								{#if activeIsbn()}<span>ISBN: {activeIsbn()}</span>{/if}
								{#if book.pages}<span>{book.pages} pages</span>{/if}
								{#if book.publishYear}<span>{book.publishYear}</span>{/if}
								{#if book.language}<span>{book.language.toUpperCase()}</span>{/if}
								{#if book.publisher}<span>{book.publisher}</span>{/if}
							</div>
							{#if book.dimensions}
								<p class="text-[11px] text-slate-400 mt-0.5">{book.dimensions}</p>
							{/if}
						</div>
					</div>
				{/if}

				<!-- Editions selector -->
				{#if book.editions && book.editions.length > 0}
					<div>
						<h4 class="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Editions</h4>
						<div class="space-y-1.5">
							<button
								onclick={() =>
									switchEdition({
										key: book!.key,
										isbn: book!.isbn,
										coverUrl: book!.coverUrl,
										publishYear: book!.publishYear,
										pages: book!.pages,
										binding: book!.binding,
										edition: book!.edition
									})}
								class="w-full flex items-center gap-3 p-2 rounded-lg border text-left transition-colors {selectedEdition === null ? 'border-cyan-500 bg-cyan-50' : 'border-slate-200 hover:border-slate-300'}"
								disabled={!book.isbn}
							>
								<div class="w-8 h-12 rounded flex-shrink-0 overflow-hidden">
									<CoverImage src={book.coverUrl} fallbackSrc={book.coverFallbackUrl} altSrc={book.coverAltUrl} alt="" />
								</div>
								<div class="flex-1 min-w-0">
									<p class="text-xs font-medium text-slate-700 truncate">
										Best edition
										{#if book.binding}<span class="text-[10px] font-normal ml-1 {getBindingColor(book.binding)} px-1.5 py-0.5 rounded-full">{book.binding}</span>{/if}
										{#if !book.isbn}
											<span class="text-slate-400">(no ISBN)</span>
										{/if}
									</p>
									<p class="text-[11px] text-slate-400 truncate">
										{#if book.publishYear}{book.publishYear}{/if}
										{#if book.pages}· {book.pages} pages{/if}
									</p>
								</div>
								{#if selectedEdition === null}
									<svg class="w-4 h-4 text-cyan-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
									</svg>
								{/if}
							</button>

							{#each book.editions as edition}
								<button
									onclick={() => switchEdition(edition)}
									class="w-full flex items-center gap-3 p-2 rounded-lg border text-left transition-colors {selectedEdition?.key === edition.key ? 'border-cyan-500 bg-cyan-50' : 'border-slate-200 hover:border-slate-300'}"
									disabled={!edition.isbn}
								>
									<div class="w-8 h-12 rounded flex-shrink-0 overflow-hidden">
										<CoverImage src={edition.coverUrl} fallbackSrc={edition.coverFallbackUrl} altSrc={edition.coverAltUrl} alt="" />
									</div>
									<div class="flex-1 min-w-0">
										<p class="text-xs font-medium text-slate-700 truncate">
											Alternate edition
											{#if edition.binding}<span class="text-[10px] font-normal ml-1 {getBindingColor(edition.binding)} px-1.5 py-0.5 rounded-full">{edition.binding}</span>{/if}
											{#if !edition.isbn}
												<span class="text-slate-400">(no ISBN)</span>
											{/if}
										</p>
										<p class="text-[11px] text-slate-400 truncate">
											{#if edition.publishYear}{edition.publishYear}{/if}
											{#if edition.pages}· {edition.pages} pages{/if}
											{#if edition.isbn}· {edition.isbn}{/if}
										</p>
									</div>
									{#if selectedEdition?.key === edition.key}
										<svg class="w-4 h-4 text-cyan-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
											<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
										</svg>
									{/if}
								</button>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Buy It section -->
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

				<!-- Download formats -->
				{#if formatsLoading}
					<div class="flex items-center justify-center py-8">
						<svg class="w-6 h-6 animate-spin text-cyan-600" fill="none" viewBox="0 0 24 24">
							<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
							<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
						</svg>
						<span class="ml-2 text-sm text-slate-500">Loading formats from Anna's Archive...</span>
					</div>
				{:else if formatsError}
					<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{formatsError}</div>
				{:else if formats.length === 0}
					<div class="text-center py-6 text-slate-400 text-sm space-y-2">
						<p>No matching formats found on Anna's Archive.</p>
						<p class="text-xs">The ISBN may not be indexed, or results were filtered out because they didn't match the book title.</p>
					</div>
				{:else}
					<div class="space-y-2">
						<h4 class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Download</h4>
						{#each formats as fmt}
							<label class="flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors {selectedFormat === fmt.md5 ? 'border-cyan-500 bg-cyan-50' : 'border-slate-200 hover:border-slate-300'}">
								<input type="radio" name="format" value={fmt.md5} bind:group={selectedFormat} class="accent-cyan-600 mt-0.5" />
								<div class="flex-1 min-w-0">
									<p class="text-sm font-medium text-slate-700 truncate">{fmt.title}</p>
									<div class="flex items-center gap-2 text-xs text-slate-400">
										<span class="font-medium text-cyan-700">{fmt.extension?.toUpperCase() || 'Unknown'}</span>
										{#if fmt.filesize}
											<span>· {fmt.filesize}</span>
										{/if}
										{#if fmt.author}
											<span>· {fmt.author}</span>
										{/if}
										{#if fmt.year}
											<span>· {fmt.year}</span>
										{/if}
									</div>
									{#if fmt.publisher}
										<p class="text-xs text-slate-400 truncate">{fmt.publisher}</p>
									{/if}
								</div>
							</label>
						{/each}
					</div>
				{/if}
			</div>

			<div class="px-5 py-4 border-t border-slate-100 flex gap-3">
				<button
					onclick={close}
					class="flex-1 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
				>
					Cancel
				</button>
				<button
					onclick={queueDownload}
					disabled={!selectedFormat || formatsLoading}
					class="flex-1 py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed"
				>
					Queue Download
				</button>
			</div>
		</div>
	</div>
{/if}
