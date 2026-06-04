<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import CoverImage from '$lib/components/CoverImage.svelte';
	import DiscoveryBookModal from '$lib/components/DiscoveryBookModal.svelte';
	import BookCardSkeleton from '$lib/components/BookCardSkeleton.svelte';
	import DiscoverySection from '$lib/components/DiscoverySection.svelte';
	import { trpc } from '$lib/trpc';
	import type { DiscoveryBook } from '$lib/server/discovery/types';

	function sortByCover(books: DiscoveryBook[]): DiscoveryBook[] {
		return [...books].sort((a, b) => {
			const aHas = a.coverUrl ? 1 : 0;
			const bHas = b.coverUrl ? 1 : 0;
			return bHas - aHas;
		});
	}

	let query = $state('');
	let searching = $state(false);
	let hasSearched = $state(false);
	let searchResults = $state<DiscoveryBook[]>([]);
	let searchError = $state('');
	let searchPage = $state(1);
	let searchTotal = $state(0);
	const searchLimit = 20;
	let showFilters = $state(false);
	let filterColumn = $state<'' | 'title' | 'author' | 'subjects'>('');
	let filterYear = $state('');
	let filterLanguage = $state('eng');
	let filterBinding = $state('');

	let libraryOwned = $state(new Set<string>());
	let libraryIsbns = $state(new Set<string>());

	let recommendations = $state<DiscoveryBook[]>([]);
	let recLoading = $state(true);
	let recError = $state('');

	let popular = $state<DiscoveryBook[]>([]);
	let popLoading = $state(true);
	let popError = $state('');

	let selectedModel = '';

	let topAuthors = $state<DiscoveryBook[]>([]);
	let topAuthorTitle = $state('Top Authors');
	let topAuthorLoading = $state(true);
	let topAuthorError = $state('');
	let topAuthorHref = $state('');
	let topAuthorCuratedBy = $state('');
	let topAuthorFromCache = $state(false);

	let topSubjects = $state<DiscoveryBook[]>([]);
	let topSubjectTitle = $state('Top Genres');
	let topSubjectLoading = $state(true);
	let topSubjectError = $state('');
	let topSubjectHref = $state('');
	let topSubjectCuratedBy = $state('');
	let topSubjectFromCache = $state(false);

	let seriesCont = $state<DiscoveryBook[]>([]);
	let seriesContTitle = $state('Continue Series');
	let seriesContLoading = $state(true);
	let seriesContError = $state('');
	let seriesContHref = $state('');
	let seriesContCuratedBy = $state('');
	let seriesContFromCache = $state(false);

	let topPublishers = $state<DiscoveryBook[]>([]);
	let topPublisherTitle = $state('Top Publishers');
	let topPublisherLoading = $state(true);
	let topPublisherError = $state('');
	let topPublisherHref = $state('');
	let topPublisherCuratedBy = $state('');
	let topPublisherFromCache = $state(false);

	let selectedBook = $state<DiscoveryBook | null>(null);
	let formatModalOpen = $state(false);
	let modalRef: DiscoveryBookModal;

	let toastMsg = $state('');
	let toastTimeout: ReturnType<typeof setTimeout> | null = null;

	function showToast(msg: string) {
		toastMsg = msg;
		if (toastTimeout) clearTimeout(toastTimeout);
		toastTimeout = setTimeout(() => toastMsg = '', 4000);
	}

	$effect(() => {
		if (!query.trim()) {
			hasSearched = false;
			searchResults = [];
			searchError = '';
		}
	});

	async function loadRecommendations() {
		recLoading = true;
		recError = '';
		try {
			const seed = Math.floor(Math.random() * 1_000_000);
			const res = await trpc.discovery.getRecommendations.query({ limit: 12, seed });
			recommendations = sortByCover(res.items);
		} catch (err: any) {
			recError = err.message || 'Failed to load recommendations';
		} finally {
			recLoading = false;
		}
	}

	onMount(async () => {
		// Load library books for "In Your Library" badges
		try {
			const lib = await trpc.discovery.getLibraryBooks.query();
			for (const b of lib) {
				const key = `${(b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${(b.author || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
				libraryOwned.add(key);
				if (b.isbn) libraryIsbns.add(b.isbn.replace(/-/g, ''));
			}
		} catch { /* ignore */ }

		loadRecommendations();
		loadPopular();
		loadTopAuthors();
		loadTopSubjects();
		loadSeriesContinuations();
		loadTopPublishers();
		const q = get(page).url.searchParams.get('q');
		if (q) {
			query = q;
			handleSearch();
		}
	});

	async function loadPopular() {
		popLoading = true;
		popError = '';
		try {
			const res = await trpc.discovery.getPopular.query({ limit: 20 });
			popular = sortByCover(res.items);
		} catch (err: any) {
			popError = err.message || 'Failed to load popular books';
		} finally {
			popLoading = false;
		}
	}

	async function loadTopAuthors(forceRefresh = false) {
		topAuthorLoading = true;
		topAuthorError = '';
		try {
			const params: any = { limit: 12 };
			if (selectedModel) {
				params.model = selectedModel;
				params.useLlm = true;
			}
			if (forceRefresh) {
				const res = await trpc.discovery.refreshCuratedSection.query({
					type: 'top_authors',
					model: selectedModel || undefined,
					limit: 12
				});
				topAuthors = sortByCover(res.items);
				topAuthorTitle = res.title;
				topAuthorHref = res.entityName ? `/discover/author/${encodeURIComponent(res.entityName)}` : '';
				topAuthorCuratedBy = res.model || '';
				topAuthorFromCache = res.fromCache;
			} else {
				const res = await trpc.discovery.getUserTopAuthors.query(params);
				topAuthors = sortByCover(res.items);
				topAuthorTitle = res.title;
				topAuthorHref = res.entityName ? `/discover/author/${encodeURIComponent(res.entityName)}` : '';
				topAuthorCuratedBy = res.model || '';
				topAuthorFromCache = res.fromCache || false;
			}
		} catch (err: any) {
			topAuthorError = err.message || 'Failed to load author recommendations';
		} finally {
			topAuthorLoading = false;
		}
	}

	async function loadTopSubjects(forceRefresh = false) {
		topSubjectLoading = true;
		topSubjectError = '';
		try {
			const params: any = { limit: 12 };
			if (selectedModel) {
				params.model = selectedModel;
				params.useLlm = true;
			}
			if (forceRefresh) {
				const res = await trpc.discovery.refreshCuratedSection.query({
					type: 'top_subjects',
					model: selectedModel || undefined,
					limit: 12
				});
				topSubjects = sortByCover(res.items);
				topSubjectTitle = res.title;
				topSubjectHref = res.entityName ? `/discover/subject/${encodeURIComponent(res.entityName)}` : '';
				topSubjectCuratedBy = res.model || '';
				topSubjectFromCache = res.fromCache;
			} else {
				const res = await trpc.discovery.getUserTopSubjects.query(params);
				topSubjects = sortByCover(res.items);
				topSubjectTitle = res.title;
				topSubjectHref = res.entityName ? `/discover/subject/${encodeURIComponent(res.entityName)}` : '';
				topSubjectCuratedBy = res.model || '';
				topSubjectFromCache = res.fromCache || false;
			}
		} catch (err: any) {
			topSubjectError = err.message || 'Failed to load genre recommendations';
		} finally {
			topSubjectLoading = false;
		}
	}

	async function loadSeriesContinuations(forceRefresh = false) {
		seriesContLoading = true;
		seriesContError = '';
		try {
			const params: any = { limit: 12 };
			if (selectedModel) {
				params.model = selectedModel;
				params.useLlm = true;
			}
			if (forceRefresh) {
				const res = await trpc.discovery.refreshCuratedSection.query({
					type: 'series_continuations',
					model: selectedModel || undefined,
					limit: 12
				});
				seriesCont = sortByCover(res.items);
				seriesContTitle = res.title;
				seriesContCuratedBy = res.model || '';
				seriesContFromCache = res.fromCache;
			} else {
				const res = await trpc.discovery.getUserSeriesContinuations.query(params);
				seriesCont = sortByCover(res.items);
				seriesContTitle = res.title;
				seriesContCuratedBy = res.model || '';
				seriesContFromCache = res.fromCache || false;
			}
		} catch (err: any) {
			seriesContError = err.message || 'Failed to load series continuations';
		} finally {
			seriesContLoading = false;
		}
	}

	async function loadTopPublishers(forceRefresh = false) {
		topPublisherLoading = true;
		topPublisherError = '';
		try {
			const params: any = { limit: 12 };
			if (selectedModel) {
				params.model = selectedModel;
				params.useLlm = true;
			}
			if (forceRefresh) {
				const res = await trpc.discovery.refreshCuratedSection.query({
					type: 'top_publishers',
					model: selectedModel || undefined,
					limit: 12
				});
				topPublishers = sortByCover(res.items);
				topPublisherTitle = res.title;
				topPublisherHref = res.entityName ? `/discover/publisher/${encodeURIComponent(res.entityName)}` : '';
				topPublisherCuratedBy = res.model || '';
				topPublisherFromCache = res.fromCache;
			} else {
				const res = await trpc.discovery.getUserTopPublishers.query(params);
				topPublishers = sortByCover(res.items);
				topPublisherTitle = res.title;
				topPublisherHref = res.entityName ? `/discover/publisher/${encodeURIComponent(res.entityName)}` : '';
				topPublisherCuratedBy = res.model || '';
				topPublisherFromCache = res.fromCache || false;
			}
		} catch (err: any) {
			topPublisherError = err.message || 'Failed to load publisher recommendations';
		} finally {
			topPublisherLoading = false;
		}
	}

	async function handleSearch(page = 1) {
		const q = query.trim();
		if (!q) {
			goto('/discover', { replaceState: true });
			return;
		}
		goto(`/discover?q=${encodeURIComponent(q)}`, { replaceState: true });
		searching = true;
		hasSearched = true;
		searchPage = page;
		searchError = '';
		try {
			const params: any = { query: q, limit: searchLimit, page };
			if (filterColumn) params.column = filterColumn;
			if (filterYear) params.year = parseInt(filterYear);
			if (filterLanguage) params.language = filterLanguage;
			if (filterBinding) params.binding = filterBinding;
			const res = await trpc.discovery.search.query(params);
			searchResults = sortByCover(res.items);
			searchTotal = (res as any).total || 0;
		} catch (err: any) {
			searchError = err.message || 'Search failed';
		} finally {
			searching = false;
		}
	}

	function clearSearch() {
		query = '';
		hasSearched = false;
		searchResults = [];
		searchError = '';
		goto('/discover', { replaceState: true });
	}

	function isInLibrary(book: DiscoveryBook): boolean {
		const key = `${(book.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${(book.author || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
		if (libraryOwned.has(key)) return true;
		if (book.isbn && libraryIsbns.has(book.isbn.replace(/-/g, ''))) return true;
		return false;
	}

	function clearFilters() {
		filterColumn = '';
		filterYear = '';
		filterLanguage = 'eng';
		filterBinding = '';
	}

	async function openFormatPicker(book: DiscoveryBook) {
		selectedBook = book;
		formatModalOpen = true;
		await modalRef?.loadFormats();
	}
</script>

<svelte:head>
	<title>BookDrop — Discover</title>
</svelte:head>

<div class="space-y-6">
	<!-- Header -->
	<div class="flex items-center justify-between flex-wrap gap-3">
		<h1 class="text-2xl font-bold text-slate-800">Discover Books</h1>
	</div>

	<!-- Search + Filters -->
	<div class="space-y-2">
		<div class="flex gap-2">
			<div class="flex-1 relative">
				<svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
				</svg>
				<input
					type="text"
					bind:value={query}
					placeholder="Search by title, author, or ISBN..."
					class="w-full pl-9 pr-8 py-2.5 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500"
					onkeydown={(e) => e.key === 'Enter' && handleSearch()}
				/>
				{#if query}
					<button
						onclick={clearSearch}
						class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
						aria-label="Clear search"
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
						</svg>
					</button>
				{/if}
			</div>
			<button
				onclick={() => showFilters = !showFilters}
				class="px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
				class:bg-cyan-50={showFilters}
				class:border-cyan-300={showFilters}
				class:text-cyan-700={showFilters}
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
				</svg>
				Filters
			</button>
			<button
				onclick={handleSearch}
				disabled={searching || !query.trim()}
				class="px-5 py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
			>
				{#if searching}
					<svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
						<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
						<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
					</svg>
				{:else}
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
					</svg>
				{/if}
				Search
			</button>
		</div>

		{#if showFilters}
			<div class="flex flex-wrap gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
				<select bind:value={filterColumn} class="text-sm px-3 py-2 rounded border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
					<option value="">All fields</option>
					<option value="title">Title</option>
					<option value="author">Author</option>
					<option value="subjects">Subject</option>
				</select>
				<input
					type="number"
					bind:value={filterYear}
					placeholder="Year"
					min="1000"
					max="2099"
					class="w-24 text-sm px-3 py-2 rounded border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
				/>
				<select bind:value={filterLanguage} class="text-sm px-3 py-2 rounded border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
					<option value="eng">English</option>
					<option value="">Any language</option>
					<option value="fra">French</option>
					<option value="deu">German</option>
					<option value="spa">Spanish</option>
					<option value="ita">Italian</option>
				</select>
				<select bind:value={filterBinding} class="text-sm px-3 py-2 rounded border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
					<option value="">Any binding</option>
					<option value="Hardcover">Hardcover</option>
					<option value="Paperback">Paperback</option>
					<option value="eBook">eBook</option>
					<option value="Audiobook">Audiobook</option>
				</select>
				{#if filterColumn || filterYear || filterLanguage || filterBinding}
					<button onclick={clearFilters} class="text-sm text-cyan-600 hover:text-cyan-700 font-medium">Clear</button>
				{/if}
			</div>
		{/if}
	</div>

	{#if searchError}
		<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{searchError}</div>
	{/if}

	<!-- Results Grid -->
	{#if hasSearched}
		<div class="space-y-3">
			<h2 class="text-lg font-semibold text-slate-800 flex items-center gap-2">
				<svg class="w-5 h-5 text-cyan-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
				</svg>
				Search Results
				{#if !searching}
					<span class="text-sm font-normal text-slate-500">({searchTotal ? `${searchResults.length} of ${searchTotal}` : searchResults.length})</span>
				{/if}
			</h2>
			{#if searching}
				<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
					<BookCardSkeleton variant="standard" count={18} />
				</div>
			{:else if searchResults.length > 0}
				<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
					{#each searchResults as book}
						<button
							onclick={() => openFormatPicker(book)}
							class="text-left group bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-lg hover:border-cyan-300 transition-all duration-200"
						>
							<div class="aspect-[2/3] bg-slate-100 relative overflow-hidden">
								<CoverImage src={book.coverUrl} fallbackSrc={book.coverFallbackUrl} altSrc={book.coverAltUrl} alt={book.title} imgClass="group-hover:scale-105 transition-transform duration-300" />
								{#if book.editions && book.editions.length > 0}
									<div class="absolute bottom-2 right-2 bg-slate-800/80 text-white text-xs font-medium px-2 py-1 rounded-full backdrop-blur-sm">
										+{book.editions.length} edition{book.editions.length > 1 ? 's' : ''}
									</div>
								{/if}
							</div>
							<div class="p-3 space-y-1">
								<h3 class="font-semibold text-sm text-slate-800 line-clamp-2">{book.title}</h3>
								{#if book.author}
									<p class="text-xs text-slate-500">{book.author}</p>
								{/if}
								<div class="flex items-center gap-1.5 flex-wrap">
									{#if isInLibrary(book)}
										<span class="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-green-100 text-green-700">In Your Library</span>
									{/if}
									{#if book.binding}
										<span class="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">{book.binding}</span>
									{/if}
									{#if book.rating}
										<span class="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-700">★ {book.rating.toFixed(1)}</span>
									{/if}
								</div>
								<div class="flex items-center gap-2 text-xs text-slate-400">
									{#if book.publishYear}
										<span>{book.publishYear}</span>
									{/if}
									{#if book.pages}
										<span>· {book.pages}p</span>
									{/if}
								</div>
							</div>
						</button>
					{/each}
				</div>

				{#if searchTotal > searchLimit}
					{@const totalPages = Math.ceil(searchTotal / searchLimit)}
					<div class="flex items-center justify-center gap-2 pt-2">
						<button
							onclick={() => handleSearch(searchPage - 1)}
							disabled={searchPage <= 1}
							class="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-50"
						>
							← Prev
						</button>
						<span class="text-sm text-slate-500">Page {searchPage} of {totalPages}</span>
						<button
							onclick={() => handleSearch(searchPage + 1)}
							disabled={searchPage >= totalPages}
							class="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-50"
						>
							Next →
						</button>
					</div>
				{/if}
			{:else if !searchError}
				<div class="text-center py-12 text-slate-400">
					<svg class="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
					</svg>
					<p class="text-sm">No results found for "{query}"</p>
				</div>
			{/if}
		</div>
	{:else}
		<!-- Recommendations -->
		<div class="space-y-3">
			<div class="flex items-center justify-between">
				<h2 class="text-lg font-semibold text-slate-800 flex items-center gap-2">
					<svg class="w-5 h-5 text-cyan-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
					</svg>
					Recommended for You
				</h2>
				<button
					onclick={loadRecommendations}
					disabled={recLoading}
					class="p-1.5 rounded-lg text-slate-400 hover:text-cyan-600 hover:bg-cyan-50 disabled:opacity-50 transition-colors"
					title="Reload recommendations"
					aria-label="Reload recommendations"
				>
					<svg class="w-4 h-4 {recLoading ? 'animate-spin' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
					</svg>
				</button>
			</div>
			{#if recLoading}
				<div class="flex gap-3 overflow-x-auto pb-2">
					<BookCardSkeleton variant="compact" count={8} />
				</div>
			{:else if recError}
				<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{recError}</div>
			{:else if recommendations.length > 0}
				<div class="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth">
					{#each recommendations as book}
						<button
							onclick={() => openFormatPicker(book)}
							class="flex-shrink-0 w-28 text-left group bg-white rounded-lg border border-slate-200 overflow-hidden hover:shadow-md hover:border-cyan-300 transition-all duration-200 snap-start"
						>
							<div class="h-40 bg-slate-100 relative overflow-hidden">
								<CoverImage src={book.coverUrl} fallbackSrc={book.coverFallbackUrl} altSrc={book.coverAltUrl} alt={book.title} imgClass="group-hover:scale-105 transition-transform duration-300" />
								{#if book.editions && book.editions.length > 0}
									<div class="absolute bottom-1.5 right-1.5 bg-slate-800/80 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-full backdrop-blur-sm">
										+{book.editions.length}
									</div>
								{/if}
							</div>
							<div class="p-2 space-y-0.5">
								<h3 class="font-medium text-xs text-slate-800 line-clamp-2 leading-snug">{book.title}</h3>
								{#if book.author}
									<p class="text-[11px] text-slate-500 truncate">{book.author}</p>
								{/if}
								{#if book.publishYear}
									<p class="text-[10px] text-slate-400">{book.publishYear}</p>
								{/if}
							</div>
						</button>
					{/each}
				</div>
			{:else}
				<div class="text-center py-6 text-slate-400">
					<p class="text-sm">Add some books to your library to get personalized recommendations.</p>
				</div>
			{/if}
		</div>

		<DiscoverySection
			title={seriesContTitle}
			books={seriesCont}
			loading={seriesContLoading}
			error={seriesContError}
			seeAllHref={seriesContHref}
			onSelect={openFormatPicker}
			onRefresh={() => loadSeriesContinuations()}
			curatedBy={seriesContCuratedBy}
			fromCache={seriesContFromCache}
		/>

		<DiscoverySection
			title={topAuthorTitle}
			books={topAuthors}
			loading={topAuthorLoading}
			error={topAuthorError}
			seeAllHref={topAuthorHref}
			onSelect={openFormatPicker}
			onRefresh={() => loadTopAuthors()}
			curatedBy={topAuthorCuratedBy}
			fromCache={topAuthorFromCache}
		/>

		<DiscoverySection
			title={topSubjectTitle}
			books={topSubjects}
			loading={topSubjectLoading}
			error={topSubjectError}
			seeAllHref={topSubjectHref}
			onSelect={openFormatPicker}
			onRefresh={() => loadTopSubjects()}
			curatedBy={topSubjectCuratedBy}
			fromCache={topSubjectFromCache}
		/>

		<DiscoverySection
			title={topPublisherTitle}
			books={topPublishers}
			loading={topPublisherLoading}
			error={topPublisherError}
			seeAllHref={topPublisherHref}
			onSelect={openFormatPicker}
			onRefresh={() => loadTopPublishers()}
			curatedBy={topPublisherCuratedBy}
			fromCache={topPublisherFromCache}
		/>

		<!-- Popular Books -->
		<div class="space-y-3">
			<h2 class="text-lg font-semibold text-slate-800 flex items-center gap-2">
				<svg class="w-5 h-5 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.879 16.121A3 3 0 1012.015 11L11 14H9c0 .768.293 1.536.879 2.121z" />
				</svg>
				Popular Right Now
			</h2>
			{#if popLoading}
				<div class="flex gap-3 overflow-x-auto pb-2">
					<BookCardSkeleton variant="compact" count={8} />
				</div>
			{:else if popError}
				<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{popError}</div>
			{:else if popular.length > 0}
				<div class="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth">
					{#each popular as book}
						<button
							onclick={() => openFormatPicker(book)}
							class="flex-shrink-0 w-28 text-left group bg-white rounded-lg border border-slate-200 overflow-hidden hover:shadow-md hover:border-cyan-300 transition-all duration-200 snap-start"
						>
							<div class="h-40 bg-slate-100 relative overflow-hidden">
								<CoverImage src={book.coverUrl} fallbackSrc={book.coverFallbackUrl} altSrc={book.coverAltUrl} alt={book.title} imgClass="group-hover:scale-105 transition-transform duration-300" />
								{#if book.editions && book.editions.length > 0}
									<div class="absolute bottom-1.5 right-1.5 bg-slate-800/80 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-full backdrop-blur-sm">
										+{book.editions.length}
									</div>
								{/if}
							</div>
							<div class="p-2 space-y-0.5">
								<h3 class="font-medium text-xs text-slate-800 line-clamp-2 leading-snug">{book.title}</h3>
								{#if book.author}
									<p class="text-[11px] text-slate-500 truncate">{book.author}</p>
								{/if}
								{#if book.publishYear}
									<p class="text-[10px] text-slate-400">{book.publishYear}</p>
								{/if}
							</div>
						</button>
					{/each}
				</div>
			{:else}
				<div class="text-center py-6 text-slate-400">
					<p class="text-sm">No popular books available right now.</p>
				</div>
			{/if}
		</div>
	{/if}

	{#if toastMsg}
		<div class="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg bg-slate-800 text-white text-sm font-medium shadow-lg"
			style="animation: fadeInDown 0.2s ease-out"
		>
			{toastMsg}
		</div>
	{/if}
</div>

<DiscoveryBookModal bind:this={modalRef} bind:open={formatModalOpen} book={selectedBook} onQueued={(title) => showToast(`Queued "${title}" for download`)} />
