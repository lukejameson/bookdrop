<script lang="ts">
	let {
		src,
		alt,
		fallbackSrc,
		altSrc,
		class: cls = '',
		imgClass = ''
	}: {
		src: string | null | undefined;
		alt: string;
		fallbackSrc?: string | null | undefined;
		altSrc?: string | null | undefined;
		class?: string;
		imgClass?: string;
	} = $props();

	let loaded = $state(false);
	let error = $state(false);
	// svelte-ignore state_referenced_locally
	let currentSrc = $state(src);

	const img = new Image();
	img.onload = () => { loaded = true; };
	img.onerror = () => { handleImgError(); };

	$effect(() => {
		if (src) {
			loaded = false;
			error = false;
			currentSrc = src;
			img.src = src;
		} else {
			currentSrc = src;
			error = true;
		}
	});

	function handleImgError() {
		if (fallbackSrc && currentSrc !== fallbackSrc) {
			currentSrc = fallbackSrc;
			img.src = fallbackSrc;
		} else if (altSrc && currentSrc !== altSrc) {
			currentSrc = altSrc;
			img.src = altSrc;
		} else {
			error = true;
		}
	}
</script>

<div class="relative w-full h-full bg-slate-100 {cls}">
	{#if !loaded && !error && currentSrc}
		<div class="absolute inset-0 bg-slate-200 animate-pulse flex items-center justify-center">
			<svg class="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
			</svg>
		</div>
	{/if}
	{#if error || !currentSrc}
		<div class="absolute inset-0 flex flex-col items-center justify-center text-slate-400 p-4 text-center">
			<svg class="w-10 h-10 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
			</svg>
			<span class="text-xs truncate max-w-full">{alt}</span>
		</div>
	{/if}
	{#if currentSrc}
		<img
			src={currentSrc}
			{alt}
			class="absolute inset-0 w-full h-full object-cover {imgClass}"
			loading="lazy"
			onerror={handleImgError}
		/>
	{/if}
</div>
