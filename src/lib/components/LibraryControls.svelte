<script lang="ts">
	let {
		search = $bindable(''),
		sort = $bindable('date'),
		order = $bindable('desc'),
		viewMode = $bindable('grid'),
		onSearch
	}: {
		search: string;
		sort: string;
		order: string;
		viewMode?: string;
		onSearch: () => void;
	} = $props();

	function toggleOrder() {
		order = order === 'asc' ? 'desc' : 'asc';
		onSearch();
	}
</script>

<div class="flex flex-col sm:flex-row gap-3 mb-4">
	<div class="flex-1 relative">
		<svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
		</svg>
		<input
			type="text"
			bind:value={search}
			placeholder="Search title, author, filename..."
			onkeydown={(e) => e.key === 'Enter' && onSearch()}
			class="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-cyan-500"
		/>
	</div>
	<div class="flex gap-2">
		<select
			bind:value={sort}
			onchange={onSearch}
			class="rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 bg-white"
		>
			<option value="date">Date added</option>
			<option value="title">Title</option>
			<option value="author">Author</option>
		</select>
		<button
			onclick={toggleOrder}
			class="p-2.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
			aria-label={order === 'asc' ? 'Ascending' : 'Descending'}
		>
			{#if order === 'asc'}
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" /></svg>
			{:else}
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h5m-5 4h5m4-4l4 4m0 0l4-4m-4 4V4" /></svg>
			{/if}
		</button>
		<button
			onclick={() => viewMode = viewMode === 'grid' ? 'list' : 'grid'}
			class="p-2.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
			aria-label={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
		>
			{#if viewMode === 'grid'}
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
				</svg>
			{:else}
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
				</svg>
			{/if}
		</button>
	</div>
</div>
