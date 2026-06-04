<script lang="ts">
	import { onMount } from 'svelte';
	import { trpc } from '$lib/trpc';
	import { createJobPoller } from '$lib/stores/jobPoll.svelte';
	import UploadZone from '$lib/components/UploadZone.svelte';
	import UrlImportModal from '$lib/components/UrlImportModal.svelte';
	import LibraryControls from '$lib/components/LibraryControls.svelte';
	import LibraryFilters from '$lib/components/LibraryFilters.svelte';
	import BookGrid from '$lib/components/BookGrid.svelte';
	import BookDetailSheet from '$lib/components/BookDetailSheet.svelte';

	let books = $state<any[]>([]);
	let loading = $state(true);
	let search = $state('');
	let sort = $state('date');
	let order = $state('desc');
	let viewMode = $state('grid');
	let selectedBook = $state<any | null>(null);
	let detailOpen = $state(false);
	let urlModalOpen = $state(false);
	let adding = $state(false);
	const poller = createJobPoller();
	let pendingUrl = $state('');

	let authors = $state<{ id: string; name: string }[]>([]);
	let subjects = $state<{ id: string; name: string }[]>([]);
	let seriesList = $state<{ id: string; name: string }[]>([]);
	let selectedAuthorId = $state('');
	let selectedSubjectId = $state('');
	let selectedSeriesId = $state('');
	let selectedBinding = $state('');
	let selectedRatingMin = $state(0);

	let offset = $state(0);
	let total = $state(0);
	let hasMore = $state(false);

	async function loadFilters() {
		const [aRes, sRes, seRes] = await Promise.all([
			trpc.author.listAll.query(),
			trpc.subject.listAll.query(),
			trpc.series.list.query({ limit: 100 })
		]);
		authors = aRes.items;
		subjects = sRes.items;
		seriesList = seRes.items;
	}

	async function loadBooks(silent = false, append = false) {
		if (!silent) loading = true;
		if (!append) offset = 0;
		try {
			const result = await trpc.book.list.query({
				search,
				sort: sort as any,
				order: order as any,
				limit: 50,
				offset: append ? offset : 0,
				authorId: selectedAuthorId || undefined,
				subjectId: selectedSubjectId || undefined,
				seriesId: selectedSeriesId || undefined,
				binding: selectedBinding || undefined,
				ratingMin: selectedRatingMin > 0 ? selectedRatingMin : undefined
			});
			if (append) {
				books = [...books, ...result.items];
			} else {
				books = result.items;
			}
			total = result.total;
			hasMore = books.length < total;
			if (append) offset += 50;
			if (selectedBook && detailOpen) {
				const refreshed = books.find((b) => b.id === selectedBook!.id);
				if (refreshed) selectedBook = refreshed;
			}
		} finally {
			if (!silent) loading = false;
		}
	}

	async function loadMore() {
		await loadBooks(false, true);
	}

	function pollJob(jobId: string) {
		poller.start(jobId, () => {
			loadBooks(true);
			loadFilters();
		});
	}

	async function handleAddBook(fileList: FileList) {
		for (const file of fileList) {
			adding = true;
			poller.state.status = `Adding ${file.name}...`;
			const formData = new FormData();
			formData.append('file', file);
			try {
				const res = await fetch('/api/upload', { method: 'POST', body: formData });
				const data = await res.json();
				if (res.ok && data.jobId) {
					pollJob(data.jobId);
				} else {
					poller.state.status = `Failed to add ${file.name}`;
					setTimeout(() => poller.reset(), 3000);
				}
			} catch {
				poller.state.status = `Failed to add ${file.name}`;
				setTimeout(() => poller.reset(), 3000);
			} finally {
				adding = false;
			}
		}
	}

	async function handleImportUrl(url: string) {
		poller.state.status = 'Adding URL...';
		try {
			const result = await trpc.book.importUrl.mutate({ url });
			if (result.jobId) pollJob(result.jobId);
		} catch (err: any) {
			poller.state.status = err.message || 'Failed to import URL';
			setTimeout(() => poller.reset(), 3000);
		}
	}

	async function handleScanFolder() {
		poller.state.status = 'Scanning folder...';
		try {
			const result = await trpc.book.scanFolder.mutate();
			if (result.jobId) pollJob(result.jobId);
		} catch (err: any) {
			poller.state.status = err.message || 'Failed to start scan';
			setTimeout(() => poller.reset(), 3000);
		}
	}

	function selectBook(book: any) {
		selectedBook = book;
		detailOpen = true;
	}

	async function handleDelete() {
		if (!selectedBook) return;
		await trpc.book.delete.mutate({ id: selectedBook.id });
		await loadBooks();
	}

	async function handleRefresh() {
		if (!selectedBook) return;
		const result = await trpc.book.refreshMetadata.mutate({ id: selectedBook.id });
		if (result.jobId) pollJob(result.jobId);
	}

	async function handleUpdate(data: { title?: string; author?: string; description?: string; isbn?: string; coverUrl?: string }) {
		if (!selectedBook) return;
		await trpc.book.update.mutate({ id: selectedBook.id, ...data });
		await loadBooks();
	}

	onMount(() => {
		loadBooks();
		loadFilters();
	});
</script>

<svelte:head>
	<title>BookDrop — Library</title>
</svelte:head>

<div class="space-y-4">
	<UploadZone onAddBook={handleAddBook} />

	{#if poller.state.status}
		<div class="space-y-2">
			<div class="text-sm text-cyan-700 bg-cyan-50 border border-cyan-200 rounded-lg px-3 py-2 text-center font-medium">
				{poller.state.status}
				{#if poller.state.progress >= 0 && poller.state.progress < 100}
					<span class="ml-1 text-cyan-800">{poller.state.progress}%</span>
				{/if}
			</div>
			{#if poller.state.progress >= 0 && poller.state.progress < 100}
				<div class="w-full h-3 bg-slate-200 rounded-full overflow-hidden border border-slate-300">
					{#if poller.state.progress === 0}
						<div class="h-full bg-cyan-400 rounded-full animate-pulse w-1/3"></div>
					{:else}
						<div class="h-full bg-cyan-500 rounded-full transition-all duration-300" style="width: {poller.state.progress}%"></div>
					{/if}
				</div>
			{/if}
		</div>
	{/if}

	<LibraryControls bind:search bind:sort bind:order bind:viewMode onSearch={loadBooks} />

	<LibraryFilters
		{authors}
		{subjects}
		series={seriesList}
		bind:selectedAuthorId
		bind:selectedSubjectId
		bind:selectedSeriesId
		bind:selectedBinding
		bind:selectedRatingMin
		onChange={loadBooks}
	/>

	<BookGrid {books} {loading} {viewMode} onSelect={selectBook}
		emptyMessage={
			selectedAuthorId || selectedSubjectId || selectedSeriesId || selectedBinding || selectedRatingMin > 0 || search
				? 'No books match your filters. Try adjusting or clearing them.'
				: 'No books yet. Search for books to download or add your own.'
		}
	/>

	{#if hasMore && !loading}
		<div class="flex justify-center pt-4">
			<button
				onclick={loadMore}
				class="px-6 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 hover:border-cyan-300 transition-colors"
			>
				Load more ({books.length} of {total})
			</button>
		</div>
	{/if}
</div>

<UrlImportModal bind:open={urlModalOpen} bind:pastedUrl={pendingUrl} onSubmit={handleImportUrl} />
<BookDetailSheet bind:open={detailOpen} book={selectedBook} onDelete={handleDelete} onRefresh={handleRefresh} onUpdate={handleUpdate} />
