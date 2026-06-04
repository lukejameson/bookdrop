<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { trpc } from '$lib/trpc';
	import type { DiscoveryBook } from '$lib/server/discovery/types';

	import { createJobPoller } from '$lib/stores/jobPoll.svelte';
	import UrlImportModal from '$lib/components/UrlImportModal.svelte';
	import QuickFunctions from '$lib/components/QuickFunctions.svelte';
	import BookCarousel from '$lib/components/BookCarousel.svelte';
	import BookDetailSheet from '$lib/components/BookDetailSheet.svelte';
	import DiscoveryBookModal from '$lib/components/DiscoveryBookModal.svelte';

	// ── Page loading ──
	let pageLoading = $state(true);

	// ── Library books ──
	let recentBooks = $state<any[]>([]);
	let selectedBook = $state<any | null>(null);
	let detailOpen = $state(false);

	// ── Discovery books ──
	let recommendations = $state<DiscoveryBook[]>([]);
	let selectedDiscoveryBook = $state<DiscoveryBook | null>(null);
	let discoveryModalOpen = $state(false);
	let discoveryModalRef: DiscoveryBookModal;

	// ── Genre carousels ──
	let userSubjects = $state<{ id: string; name: string; count: number }[]>([]);
	let genreBooks = $state<Record<string, DiscoveryBook[]>>({});

	// ── Add Book / Import ──
	const poller = createJobPoller();
	let urlModalOpen = $state(false);
	let pendingUrl = $state('');
	let fileInputRef: HTMLInputElement;

	function isValidUrl(str: string): boolean {
		try { new URL(str); return true; } catch { return false; }
	}

	function handleSearchSubmit(query: string) {
		goto(`/discover?q=${encodeURIComponent(query)}`);
	}

	function handlePaste(e: ClipboardEvent) {
		const target = e.target as HTMLElement;
		if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
		const text = e.clipboardData?.getData('text') || '';
		if (isValidUrl(text) && !urlModalOpen && !detailOpen && !discoveryModalOpen) {
			e.preventDefault();
			pendingUrl = text;
			urlModalOpen = true;
		}
	}

	async function fetchAllData() {
		const seed = Math.floor(Math.random() * 1_000_000);

		const [recentRes, recRes, subjRes] = await Promise.all([
			trpc.book.listRecent.query({ limit: 20 }).catch(() => ({ items: [] })),
			trpc.discovery.getRecommendations.query({ limit: 12, seed }).catch(() => ({ items: [] })),
			trpc.book.listUserSubjects.query().catch(() => ({ items: [] }))
		]);

		recentBooks = recentRes.items;
		recommendations = recRes.items;

		const topSubjects = subjRes.items.slice(0, 4);
		userSubjects = topSubjects;

		if (topSubjects.length > 0) {
			const genreResults = await Promise.all(
				topSubjects.map((s) =>
					trpc.discovery.getGenreRecommendations
						.query({ subject: s.name, limit: 12 })
						.catch(() => ({ items: [] }))
				)
			);
			for (let i = 0; i < topSubjects.length; i++) {
				genreBooks[topSubjects[i].name] = genreResults[i].items;
			}
		}
	}

	async function loadInitial() {
		pageLoading = true;
		await fetchAllData();
		pageLoading = false;
	}

	async function refreshSilently() {
		await fetchAllData();
	}

	function pollJob(jobId: string) {
		poller.start(jobId, refreshSilently);
	}

	async function handleAddBook(fileList: FileList) {
		for (const file of fileList) {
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



	function selectLibraryBook(book: any) {
		selectedBook = book;
		detailOpen = true;
	}

	async function handleDelete() {
		if (!selectedBook) return;
		await trpc.book.delete.mutate({ id: selectedBook.id });
		await refreshSilently();
	}

	async function handleRefresh() {
		if (!selectedBook) return;
		const result = await trpc.book.refreshMetadata.mutate({ id: selectedBook.id });
		if (result.jobId) pollJob(result.jobId);
	}

	async function handleUpdate(data: { title?: string; author?: string; description?: string; isbn?: string; coverUrl?: string }) {
		if (!selectedBook) return;
		await trpc.book.update.mutate({ id: selectedBook.id, ...data });
		await refreshSilently();
	}

	async function openDiscoveryBook(book: DiscoveryBook) {
		selectedDiscoveryBook = book;
		discoveryModalOpen = true;
		await discoveryModalRef?.loadFormats();
	}

	function handleDiscoveryQueued(title: string) {
		poller.state.status = `Queued "${title}" for download`;
		setTimeout(() => poller.reset(), 4000);
	}

	onMount(() => {
		window.addEventListener('paste', handlePaste);
		loadInitial();
		return () => {
			window.removeEventListener('paste', handlePaste);
		};
	});
</script>

<svelte:head>
	<title>BookDrop — Home</title>
</svelte:head>

<div class="space-y-5">
	<!-- Quick Functions -->
	<QuickFunctions onAddBook={() => fileInputRef?.click()} onSearchSubmit={handleSearchSubmit} />
	<input bind:this={fileInputRef} type="file" multiple accept=".pdf,.epub,.mobi,.azw3,.azw,.cbz,.cbr,.txt,.html,.rtf,.djvu,.fb2" class="hidden" onchange={(e) => {
		const target = e.target as HTMLInputElement;
		if (target.files?.length) handleAddBook(target.files);
		target.value = '';
	}} />

	<!-- Add Status -->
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

	<!-- My Library -->
	<BookCarousel
		title="My Library"
		icon="📚"
		books={recentBooks}
		loading={pageLoading}
		onSelect={selectLibraryBook}
		emptyMessage="Your library is empty. Search for books to download, or add your own."

		seeAllHref="/library"
		emptyActionHref="/library"
		emptyActionLabel="Go to Library"
	/>

	<div class="border-t border-slate-200 pt-4"></div>

	<!-- Recommendations -->
	<BookCarousel
		title="Recommended for You"
		icon="⭐"
		books={recommendations.map(b => ({ id: b.key, title: b.title, author: b.author, coverUrl: b.coverUrl, filename: b.title }))}
		loading={pageLoading}
		onSelect={(b) => openDiscoveryBook(recommendations.find(r => r.key === b.id)!)}
		emptyMessage="Add books to your library to get personalized recommendations."
	/>

	<!-- Genre Carousels -->
	{#each userSubjects as subject}
		<BookCarousel
			title={`${subject.name} Recommendations`}
			icon="🏷️"
			books={(genreBooks[subject.name] || []).map(b => ({ id: b.key, title: b.title, author: b.author, coverUrl: b.coverUrl, filename: b.title }))}
			loading={pageLoading}
			onSelect={(b) => openDiscoveryBook((genreBooks[subject.name] || []).find(r => r.key === b.id)!)}
			emptyMessage={`No ${subject.name} recommendations found.`}
		/>
	{/each}
</div>

<UrlImportModal bind:open={urlModalOpen} bind:pastedUrl={pendingUrl} onSubmit={handleImportUrl} />
<BookDetailSheet bind:open={detailOpen} book={selectedBook} onDelete={handleDelete} onRefresh={handleRefresh} onUpdate={handleUpdate} />
<DiscoveryBookModal bind:this={discoveryModalRef} bind:open={discoveryModalOpen} book={selectedDiscoveryBook} onQueued={handleDiscoveryQueued} />
