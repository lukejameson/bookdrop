<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { trpc } from '$lib/trpc';
	import UploadZone from '$lib/components/UploadZone.svelte';
	import UrlImportModal from '$lib/components/UrlImportModal.svelte';
	import LibraryControls from '$lib/components/LibraryControls.svelte';
	import BookGrid from '$lib/components/BookGrid.svelte';
	import BookDetailSheet from '$lib/components/BookDetailSheet.svelte';
	import type { InferSelectModel } from 'drizzle-orm';
	import type { books as booksSchema } from '$lib/server/db/schema';

	let books = $state<InferSelectModel<typeof booksSchema>[]>([]);
	let loading = $state(true);
	let search = $state('');
	let sort = $state('date');
	let order = $state('desc');
	let viewMode = $state('list');
	let selectedBook = $state<InferSelectModel<typeof booksSchema> | null>(null);
	let detailOpen = $state(false);
	let urlModalOpen = $state(false);
	let uploading = $state(false);
	let uploadStatus = $state('');
	let jobProgress = $state(0);
	let pendingUrl = $state('');

	function isValidUrl(str: string): boolean {
		try {
			new URL(str);
			return true;
		} catch {
			return false;
		}
	}

	function handlePaste(e: ClipboardEvent) {
		const target = e.target as HTMLElement;
		if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
		const text = e.clipboardData?.getData('text') || '';
		if (isValidUrl(text) && !urlModalOpen && !detailOpen) {
			e.preventDefault();
			pendingUrl = text;
			urlModalOpen = true;
		}
	}

	async function loadBooks(silent = false) {
		if (!silent) loading = true;
		try {
			const result = await trpc.book.list.query({ search, sort: sort as any, order: order as any, limit: 50, offset: 0 });
			books = result.items;
			// Refresh selectedBook if detail sheet is open so new metadata shows
			if (selectedBook && detailOpen) {
				const refreshed = books.find((b) => b.id === selectedBook!.id);
				if (refreshed) selectedBook = refreshed;
			}
		} finally {
			if (!silent) loading = false;
		}
	}

	async function pollJob(jobId: string) {
		uploadStatus = 'Processing...';
		jobProgress = 0;
		const interval = setInterval(async () => {
			try {
				const res = await fetch(`/api/job/${jobId}`);
				if (!res.ok) return;
				const data = await res.json();
				jobProgress = data.progress ?? 0;
				if (data.state === 'completed') {
					clearInterval(interval);
					uploadStatus = '';
					jobProgress = 0;
					loadBooks(true);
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

		// Auto-stop after 5 minutes
		setTimeout(() => { clearInterval(interval); jobProgress = 0; }, 300_000);
	}

	async function handleUpload(fileList: FileList) {
		for (const file of fileList) {
			uploading = true;
			uploadStatus = `Uploading ${file.name}...`;
			const formData = new FormData();
			formData.append('file', file);
			try {
				const res = await fetch('/api/upload', { method: 'POST', body: formData });
				const data = await res.json();
				if (res.ok && data.jobId) {
					pollJob(data.jobId);
				} else {
					uploadStatus = `Failed to upload ${file.name}`;
					setTimeout(() => uploadStatus = '', 3000);
				}
			} catch {
				uploadStatus = `Failed to upload ${file.name}`;
				setTimeout(() => uploadStatus = '', 3000);
			} finally {
				uploading = false;
			}
		}
	}

	async function handleImportUrl(url: string) {
		uploadStatus = 'Adding URL...';
		try {
			const result = await trpc.book.importUrl.mutate({ url });
			if (result.jobId) {
				pollJob(result.jobId);
			}
		} catch (err: any) {
			uploadStatus = err.message || 'Failed to import URL';
			setTimeout(() => uploadStatus = '', 3000);
		}
	}

	function selectBook(book: InferSelectModel<typeof booksSchema>) {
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
		if (result.jobId) {
			pollJob(result.jobId);
		}
	}

	async function handleUpdate(data: { title?: string; author?: string; description?: string; isbn?: string; coverUrl?: string }) {
		if (!selectedBook) return;
		await trpc.book.update.mutate({ id: selectedBook.id, ...data });
		await loadBooks();
	}

	onMount(() => {
		window.addEventListener('paste', handlePaste);
		loadBooks();
		const interval = setInterval(() => loadBooks(true), 10000);
		return () => {
			window.removeEventListener('paste', handlePaste);
			clearInterval(interval);
		};
	});
</script>

<svelte:head>
	<title>BookDrop — Library</title>
</svelte:head>

<div class="space-y-4">
	<UploadZone onUpload={handleUpload} />

	{#if uploadStatus}
		<div class="space-y-2">
			<div class="text-sm text-cyan-700 bg-cyan-50 border border-cyan-200 rounded-lg px-3 py-2 text-center font-medium">
				{uploadStatus}
				{#if jobProgress >= 0 && jobProgress < 100}
					<span class="ml-1 text-cyan-800">{jobProgress}%</span>
				{/if}
			</div>
			{#if jobProgress >= 0 && jobProgress < 100}
				<div class="w-full h-3 bg-slate-200 rounded-full overflow-hidden border border-slate-300">
					{#if jobProgress === 0}
						<div class="h-full bg-cyan-400 rounded-full animate-pulse w-1/3"></div>
					{:else}
						<div class="h-full bg-cyan-500 rounded-full transition-all duration-300" style="width: {jobProgress}%"></div>
					{/if}
				</div>
			{/if}
		</div>
	{/if}

	<div class="flex gap-2">
		<button
			onclick={() => urlModalOpen = true}
			class="flex-1 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2"
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
			</svg>
			Import from URL
		</button>
		{#if $page.data.zlibraryEnabled}
			<a
				href="/search"
				class="flex-1 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2"
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
				</svg>
				Search Z-Library
			</a>
		{/if}
	</div>

	<LibraryControls bind:search bind:sort bind:order bind:viewMode onSearch={loadBooks} />

	<BookGrid {books} {loading} {viewMode} onSelect={selectBook} />
</div>

<UrlImportModal bind:open={urlModalOpen} bind:pastedUrl={pendingUrl} onSubmit={handleImportUrl} />
<BookDetailSheet bind:open={detailOpen} book={selectedBook} onDelete={handleDelete} onRefresh={handleRefresh} onUpdate={handleUpdate} />
