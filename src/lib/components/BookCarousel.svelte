<script lang="ts">
	import CoverImage from '$lib/components/CoverImage.svelte';

	interface CarouselBook {
		id: string;
		title?: string | null;
		author?: string | null;
		coverUrl?: string | null;
		filename: string;
	}

	let {
		title,
		icon,
		books,
		loading = false,
		onSelect,
		emptyMessage = 'No books to show.',
		seeAllHref = '',
		emptyActionHref = '',
		emptyActionLabel = ''
	}: {
		title: string;
		icon?: string;
		books: CarouselBook[];
		loading?: boolean;
		onSelect: (book: CarouselBook) => void;
		emptyMessage?: string;
		seeAllHref?: string;
		emptyActionHref?: string;
		emptyActionLabel?: string;
	} = $props();

	// Enough skeletons to fill a wide desktop viewport (1920px / ~124px per item ≈ 15)
	const SKELETON_COUNT = 15;
</script>

<div class="space-y-2">
	<div class="flex items-center justify-between">
		<div class="flex items-center gap-2">
			{#if icon}
				<span class="text-lg">{icon}</span>
			{/if}
			<h2 class="text-base font-semibold text-slate-800">{title}</h2>
		</div>
		{#if seeAllHref}
			<a href={seeAllHref} class="text-sm font-medium text-cyan-700 hover:text-cyan-800 transition-colors">See all →</a>
		{/if}
	</div>

	{#if loading}
		<div class="flex gap-3 items-start overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth scrollbar-hide">
			{#each Array(SKELETON_COUNT) as _}
				<div class="flex flex-col flex-shrink-0 w-28 text-left snap-start">
					<div class="h-40 shrink-0 rounded-lg border border-slate-200 bg-slate-200 overflow-hidden shadow-sm animate-pulse">
						<div class="w-full h-full flex items-center justify-center">
							<svg class="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
							</svg>
						</div>
					</div>
					<div class="mt-2 px-0.5 space-y-1 min-h-[2.25rem]">
						<div class="h-3.5 bg-slate-200 rounded animate-pulse w-full"></div>
						<div class="h-3 bg-slate-200 rounded animate-pulse w-2/3"></div>
					</div>
				</div>
			{/each}
		</div>
	{:else if books.length === 0}
		<div class="text-center py-10 text-slate-400 text-sm space-y-3">
			<p>{emptyMessage}</p>
			{#if emptyActionHref && emptyActionLabel}
				<a href={emptyActionHref} class="inline-block px-4 py-2 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 transition-colors">{emptyActionLabel}</a>
			{/if}
		</div>
	{:else}
		<div class="flex gap-3 items-start overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth scrollbar-hide">
			{#each books as book}
				<button
					onclick={() => onSelect(book)}
					class="flex flex-col flex-shrink-0 w-28 text-left group snap-start"
				>
					<div class="h-40 shrink-0 rounded-lg border border-slate-200 bg-white overflow-hidden shadow-sm group-hover:shadow-md group-hover:border-cyan-300 transition-all duration-200">
						<CoverImage src={book.coverUrl} alt={book.title || book.filename} />
					</div>
					<div class="mt-2 px-0.5 min-h-[2.25rem]">
						<p class="text-xs font-medium text-slate-800 line-clamp-2 leading-snug">{book.title || book.filename}</p>
						{#if book.author}
							<p class="text-[11px] text-slate-500 truncate mt-1">{book.author}</p>
						{/if}
					</div>
				</button>
			{/each}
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
