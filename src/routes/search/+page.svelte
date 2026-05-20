<script lang="ts">
	import { page } from '$app/stores';
	import { trpc } from '$lib/trpc';
	import ZLibraryBookCard from '$lib/components/ZLibraryBookCard.svelte';
	import ZLibraryBookDetailSheet from '$lib/components/ZLibraryBookDetailSheet.svelte';
	import type { ZLibraryBook, ZLibraryBookDetail } from '$lib/server/zlibrary';

	let query = $state('');
	let loading = $state(false);
	let results: ZLibraryBook[] = $state([]);
	let totalPages = $state(1);
	let currentPage = $state(1);
	let selectedBook = $state<ZLibraryBookDetail | null>(null);
	let detailOpen = $state(false);
	let uploadStatus = $state('');
	let jobProgress = $state(0);

	const formats = ['PDF', 'EPUB', 'MOBI', 'AZW3', 'TXT'];
	let selectedFormats = $state<string[]>([]);

	async function doSearch(page = 1) {
		if (!query.trim()) return;
		loading = true;
		try {
			const data = await trpc.zlibrary.search.query({
				query: query.trim(),
				page,
				extensions: selectedFormats.length > 0 ? selectedFormats : undefined
			});
			results = data.books;
			totalPages = data.totalPages;
			currentPage = data.currentPage;
		} catch (err: any) {
			const msg = err.message || 'Search failed';
			if (msg.includes('datacenter') || msg.includes('Cloudflare') || msg.includes('VPS')) {
				uploadStatus = '⚠️ Z-Library blocks datacenter IPs. Install Tor (sudo apt install tor) and set ZLIBRARY_USE_TOR=true in .env';
			} else {
				uploadStatus = msg;
			}
			setTimeout(() => uploadStatus = '', 10000);
		} finally {
			loading = false;
		}
	}

	function handleSearchSubmit(e: Event) {
		e.preventDefault();
		currentPage = 1;
		doSearch(1);
	}

	function toggleFormat(fmt: string) {
		if (selectedFormats.includes(fmt)) {
			selectedFormats = selectedFormats.filter((f) => f !== fmt);
		} else {
			selectedFormats = [...selectedFormats, fmt];
		}
	}

	async function selectBook(book: ZLibraryBook) {
		try {
			const detail = await trpc.zlibrary.getBook.query({ bookId: book.id });
			selectedBook = detail;
			detailOpen = true;
		} catch (err: any) {
			uploadStatus = err.message || 'Failed to load book details';
			setTimeout(() => uploadStatus = '', 3000);
		}
	}

	async function pollJob(jobId: string) {
		uploadStatus = 'Downloading...';
		jobProgress = 0;
		const interval = setInterval(async () => {
			try {
				const res = await fetch(`/api/job/${jobId}`);
				if (!res.ok) return;
				const data = await res.json();
				jobProgress = data.progress ?? 0;
				if (data.state === 'completed') {
					clearInterval(interval);
					uploadStatus = 'Download complete';
					jobProgress = 0;
					setTimeout(() => uploadStatus = '', 3000);
				} else if (data.state === 'failed') {
					clearInterval(interval);
					uploadStatus = 'Failed: ' + (data.failedReason || 'Unknown error');
					jobProgress = 0;
					setTimeout(() => uploadStatus = '', 5000);
				}
			} catch {
				clearInterval(interval);
				jobProgress = 0;
			}
		}, 2000);
		setTimeout(() => { clearInterval(interval); jobProgress = 0; }, 300_000);
	}

	async function queueDownload(bookId: string, bookUrl: string) {
		try {
			const result = await trpc.zlibrary.queueDownload.mutate({ bookId, bookUrl });
			if (result.jobId) {
				pollJob(result.jobId);
			}
		} catch (err: any) {
			uploadStatus = err.message || 'Download failed';
			setTimeout(() => uploadStatus = '', 3000);
		}
	}

	function handleQuickDownload(e: Event, book: ZLibraryBook) {
		e.stopPropagation();
		queueDownload(book.id, book.url);
	}

	function handleDetailDownload() {
		if (!selectedBook) return;
		queueDownload(selectedBook.id, selectedBook.url);
		detailOpen = false;
	}
</script>

<svelte:head>
	<title>BookDrop — Search Z-Library</title>
</svelte:head>

<div class="space-y-4">
	<div class="flex items-center gap-2">
		<a href="/" class="text-sm text-slate-500 hover:text-slate-700 flex items-center gap-1">
			<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
			Library
		</a>
		<span class="text-slate-300">/</span>
		<span class="text-sm font-medium text-slate-700">Search Z-Library</span>
	</div>

	{#if !$page.data.zlibraryEnabled}
		<div class="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-800">
			<p class="font-medium">Z-Library search is disabled</p>
			<p class="mt-1">Set <code class="bg-amber-100 px-1 rounded">ZLIBRARY_ENABLED=true</code> in your <code class="bg-amber-100 px-1 rounded">.env</code> file to enable it.</p>
		</div>
	{:else}
		<form onsubmit={handleSearchSubmit} class="flex gap-2">
		<input
			type="text"
			bind:value={query}
			placeholder="Search Z-Library..."
			class="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-cyan-500"
		/>
		<button
			type="submit"
			disabled={loading}
			class="px-4 py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:opacity-50"
		>
			{loading ? 'Searching...' : 'Search'}
		</button>
	</form>

	<div class="flex flex-wrap gap-1.5">
		{#each formats as fmt}
			<button
				onclick={() => toggleFormat(fmt)}
				class="text-xs px-2.5 py-1 rounded-full border transition-colors {selectedFormats.includes(fmt)
					? 'bg-cyan-600 text-white border-cyan-600'
					: 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}"
			>
				{fmt}
			</button>
		{/each}
	</div>

	{#if uploadStatus}
		<div class="space-y-1">
			<div class="text-sm text-cyan-700 bg-cyan-50 border border-cyan-200 rounded-lg px-3 py-2 text-center">
				{uploadStatus}
			</div>
			{#if jobProgress > 0 && jobProgress < 100}
				<div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
					<div class="h-full bg-cyan-500 rounded-full transition-all duration-300" style="width: {jobProgress}%"></div>
				</div>
			{/if}
		</div>
	{/if}

	{#if results.length > 0}
		<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
			{#each results as book (book.id)}
				<ZLibraryBookCard
					{book}
					onClick={() => selectBook(book)}
					onQuickDownload={(e) => handleQuickDownload(e, book)}
				/>
			{/each}
		</div>

		{#if totalPages > 1}
			<div class="flex justify-center gap-2 pt-4">
				<button
					onclick={() => doSearch(currentPage - 1)}
					disabled={currentPage <= 1 || loading}
					class="px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
				>
					Previous
				</button>
				<span class="text-sm text-slate-500 self-center">Page {currentPage} of {totalPages}</span>
				<button
					onclick={() => doSearch(currentPage + 1)}
					disabled={currentPage >= totalPages || loading}
					class="px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
				>
					Next
				</button>
			</div>
		{/if}
	{:else if !loading && query}
		<div class="text-center text-slate-400 py-12">
			<p class="text-sm">No results found</p>
		</div>
		{/if}
	{/if}
</div>

{#if $page.data.zlibraryEnabled}
	<ZLibraryBookDetailSheet
		bind:open={detailOpen}
		book={selectedBook}
		onDownload={handleDetailDownload}
	/>
{/if}
