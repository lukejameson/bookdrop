<script lang="ts">
	import { page } from '$app/stores';
	import CoverImage from '$lib/components/CoverImage.svelte';
	import BookCardSkeleton from '$lib/components/BookCardSkeleton.svelte';
	import DiscoveryBookModal from '$lib/components/DiscoveryBookModal.svelte';
	import { trpc } from '$lib/trpc';
	import type { DiscoveryBook } from '$lib/server/discovery/types';

	let authorName = $derived(decodeURIComponent($page.params.name ?? ''));
	let books = $state<DiscoveryBook[]>([]);
	let loading = $state(true);
	let error = $state('');
	let currentPage = $state(1);
	let total = $state(0);
	let pageSize = 20;

	let selectedBook = $state<DiscoveryBook | null>(null);
	let formatModalOpen = $state(false);
	let modalRef: DiscoveryBookModal;

	async function loadPage(pageNum: number) {
		loading = true;
		error = '';
		try {
			const res = await trpc.discovery.browseAuthor.query({
				name: authorName,
				page: pageNum,
				pageSize
			});
			books = res.books;
			total = res.total;
			currentPage = pageNum;
		} catch (err: any) {
			error = err.message || 'Failed to load author';
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		loadPage(1);
	});

	async function openFormatPicker(book: DiscoveryBook) {
		selectedBook = book;
		formatModalOpen = true;
		await modalRef?.loadFormats();
	}

	const totalPages = $derived(Math.ceil(total / pageSize));
</script>

<svelte:head>
	<title>{authorName} — BookDrop</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex items-center gap-2 text-sm text-slate-500">
		<a href="/discover" class="hover:text-cyan-600">Discover</a>
		<span>/</span>
		<span class="text-slate-800 font-medium">Author</span>
	</div>

	<h1 class="text-2xl font-bold text-slate-800">{authorName}</h1>
	<p class="text-sm text-slate-500">{total} book{total !== 1 ? 's' : ''} found</p>

	{#if error}
		<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</div>
	{/if}

	{#if loading}
		<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
			<BookCardSkeleton variant="standard" count={12} />
		</div>
	{:else if books.length > 0}
		<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
			{#each books as book}
				<button
					onclick={() => openFormatPicker(book)}
					class="text-left group bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-lg hover:border-cyan-300 transition-all duration-200"
				>
					<div class="aspect-[2/3] bg-slate-100 relative overflow-hidden">
						<CoverImage src={book.coverUrl} fallbackSrc={book.coverFallbackUrl} altSrc={book.coverAltUrl} alt={book.title} imgClass="group-hover:scale-105 transition-transform duration-300" />
					</div>
					<div class="p-3 space-y-1">
						<h3 class="font-semibold text-sm text-slate-800 line-clamp-2">{book.title}</h3>
						{#if book.binding}
							<span class="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">{book.binding}</span>
						{/if}
						<div class="flex items-center gap-2 text-xs text-slate-400">
							{#if book.publishYear}<span>{book.publishYear}</span>{/if}
							{#if book.pages}<span>· {book.pages}p</span>{/if}
							{#if book.rating}<span>· ★ {book.rating.toFixed(1)}</span>{/if}
						</div>
					</div>
				</button>
			{/each}
		</div>

		{#if totalPages > 1}
			<div class="flex justify-center gap-2 mt-4">
				<button
					onclick={() => loadPage(currentPage - 1)}
					disabled={currentPage <= 1}
					class="px-3 py-1.5 rounded border border-slate-300 text-sm disabled:opacity-50"
				>Previous</button>
				<span class="px-3 py-1.5 text-sm text-slate-600">Page {currentPage} of {totalPages}</span>
				<button
					onclick={() => loadPage(currentPage + 1)}
					disabled={currentPage >= totalPages}
					class="px-3 py-1.5 rounded border border-slate-300 text-sm disabled:opacity-50"
				>Next</button>
			</div>
		{/if}
	{:else}
		<div class="text-center py-12 text-slate-400">
			<p>No books found for this author.</p>
		</div>
	{/if}
</div>

<DiscoveryBookModal bind:this={modalRef} bind:open={formatModalOpen} book={selectedBook} onQueued={() => {}} />
