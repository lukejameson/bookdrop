<script lang="ts">
	import CoverImage from '$lib/components/CoverImage.svelte';
	import BookCardSkeleton from '$lib/components/BookCardSkeleton.svelte';
	import type { DiscoveryBook } from '$lib/server/discovery/types';

	let {
		title,
		books,
		loading = false,
		error = '',
		seeAllHref = '',
		onSelect,
		onRefresh,
		curatedBy = '',
		fromCache = false
	}: {
		title: string;
		books: DiscoveryBook[];
		loading?: boolean;
		error?: string;
		seeAllHref?: string;
		onSelect: (book: DiscoveryBook) => void;
		onRefresh?: () => void;
		curatedBy?: string;
		fromCache?: boolean;
	} = $props();

	let hoveredBook = $state<string | null>(null);
</script>

<div class="space-y-3">
	<div class="flex items-center justify-between">
		<div class="flex items-center gap-2 flex-wrap">
			<h2 class="text-lg font-semibold text-slate-800 flex items-center gap-2">
				{title}
			</h2>
			{#if curatedBy}
				<span class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-100">
					<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
					</svg>
					Curated by {curatedBy.split('/').pop()}
					{#if fromCache}
						<span class="text-purple-400">· cached</span>
					{/if}
				</span>
			{/if}
		</div>
		<div class="flex items-center gap-1">
			{#if onRefresh}
				<button
					onclick={onRefresh}
					disabled={loading}
					class="p-1.5 rounded-lg text-slate-400 hover:text-cyan-600 hover:bg-cyan-50 disabled:opacity-50 transition-colors"
					title="Regenerate recommendations"
					aria-label="Regenerate recommendations"
				>
					<svg class="w-4 h-4 {loading ? 'animate-spin' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
					</svg>
				</button>
			{/if}
			{#if seeAllHref}
				<a
					href={seeAllHref}
					class="text-sm font-medium text-cyan-700 hover:text-cyan-800 transition-colors"
				>
					See all →
				</a>
			{/if}
		</div>
	</div>

	{#if loading}
		<div class="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
			<BookCardSkeleton variant="compact" count={8} />
		</div>
	{:else if error}
		<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
			{error}
		</div>
	{:else if books.length > 0}
		<div class="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth scrollbar-hide">
			{#each books as book}
				<button
					onclick={() => onSelect(book)}
					class="flex-shrink-0 w-28 text-left group bg-white rounded-lg border border-slate-200 overflow-hidden hover:shadow-md hover:border-cyan-300 transition-all duration-200 snap-start"
				>
					<div class="h-40 bg-slate-100 relative overflow-hidden">
						<CoverImage
							src={book.coverUrl}
							fallbackSrc={book.coverFallbackUrl}
							altSrc={book.coverAltUrl}
							alt={book.title}
							imgClass="group-hover:scale-105 transition-transform duration-300"
						/>
						{#if book.editions && book.editions.length > 0}
							<div
								class="absolute bottom-1.5 right-1.5 bg-slate-800/80 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-full backdrop-blur-sm"
							>
								+{book.editions.length}
							</div>
						{/if}
					</div>
					<div class="p-2 space-y-0.5 relative">
						<h3 class="font-medium text-xs text-slate-800 line-clamp-2 leading-snug">
							{book.title}
						</h3>
						{#if book.author}
							<p class="text-[11px] text-slate-500 truncate">{book.author}</p>
						{/if}
						<div class="flex items-center justify-between">
							{#if book.publishYear}
								<p class="text-[10px] text-slate-400">{book.publishYear}</p>
							{:else}
								<div></div>
							{/if}
							{#if book.reason}
								<div class="relative">
									<span
										onmouseenter={() => hoveredBook = book.key}
										onmouseleave={() => hoveredBook = null}
										class="text-slate-300 hover:text-cyan-500 transition-colors cursor-help"
										role="img"
										aria-label="Why recommended"
									>
										<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
											<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
										</svg>
									</span>
									{#if hoveredBook === book.key}
										<div class="absolute bottom-full right-0 mb-1 w-48 p-2 rounded-lg bg-slate-800 text-white text-[11px] leading-relaxed shadow-lg z-20"
											style="animation: fadeIn 0.15s ease-out"
										>
											{book.reason}
											<div class="absolute top-full right-2 -mt-1 w-2 h-2 bg-slate-800 rotate-45"></div>
										</div>
									{/if}
								</div>
							{/if}
						</div>
					</div>
				</button>
			{/each}
		</div>
	{:else}
		<div class="text-center py-6 text-slate-400">
			<p class="text-sm">No books to show.</p>
		</div>
	{/if}
</div>

<style>
	.scrollbar-hide {
		-ms-overflow-style: none;
		scrollbar-width: none;
	}
	.scrollbar-hide::-webkit-scrollbar {
		display: none;
	}
</style>
