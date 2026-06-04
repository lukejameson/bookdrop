<script lang="ts">
	import type { InferSelectModel } from 'drizzle-orm';
	import type { books } from '$lib/server/db/schema';
	import BookCard from './BookCard.svelte';
	import BookListItem from './BookListItem.svelte';

	let {
		books: items,
		loading,
		viewMode = 'grid',
		onSelect,
		emptyMessage = 'No books yet. Search for books to download or add your own.'
	}: {
		books: InferSelectModel<typeof books>[];
		loading: boolean;
		viewMode?: string;
		onSelect: (book: InferSelectModel<typeof books>) => void;
		emptyMessage?: string;
	} = $props();
</script>

{#if loading}
	{#if viewMode === 'list'}
		<div class="space-y-2">
			{#each Array(8) as _, i}
				<div class="bg-white rounded-lg border border-slate-200 p-3 animate-pulse flex items-center gap-3">
					<div class="flex-1 space-y-2">
						<div class="h-4 bg-slate-200 rounded w-3/4"></div>
						<div class="h-3 bg-slate-200 rounded w-1/2"></div>
					</div>
					<div class="h-3 bg-slate-200 rounded w-16"></div>
				</div>
			{/each}
		</div>
	{:else}
		<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
			{#each Array(10) as _, i}
				<div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-pulse">
					<div class="aspect-[2/3] bg-slate-200"></div>
					<div class="p-3 space-y-2">
						<div class="h-4 bg-slate-200 rounded w-3/4"></div>
						<div class="h-3 bg-slate-200 rounded w-1/2"></div>
					</div>
				</div>
			{/each}
		</div>
	{/if}
{:else if items.length === 0}
	<div class="text-center py-16">
		<svg class="w-12 h-12 text-slate-300 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
		</svg>
		<p class="text-slate-500 text-sm">{emptyMessage}</p>
	</div>
{:else if viewMode === 'list'}
	<div class="space-y-2">
		{#each items as book (book.id)}
			<BookListItem {book} onClick={() => onSelect(book)} />
		{/each}
	</div>
{:else}
	<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
		{#each items as book (book.id)}
			<BookCard {book} onClick={() => onSelect(book)} />
		{/each}
	</div>
{/if}
