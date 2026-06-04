<script lang="ts">
	let { onAddBook }: { onAddBook: (files: FileList) => void } = $props();
	let isDragging = $state(false);
	let inputRef: HTMLInputElement;

	function handleDrop(e: DragEvent) {
		e.preventDefault();
		isDragging = false;
		if (e.dataTransfer?.files.length) {
			onAddBook(e.dataTransfer.files);
		}
	}

	function handleChange(e: Event) {
		const target = e.target as HTMLInputElement;
		if (target.files?.length) {
			onAddBook(target.files);
		}
		target.value = '';
	}
</script>

<div
	class="w-full rounded-xl border-2 border-dashed transition-colors flex flex-col items-center justify-center gap-2 py-8 px-4 text-center cursor-pointer"
	class:border-cyan-400={isDragging}
	class:bg-cyan-50={isDragging}
	class:border-slate-300={!isDragging}
	class:bg-white={!isDragging}
	onclick={() => inputRef?.click()}
	onkeydown={(e) => e.key === 'Enter' && inputRef?.click()}
	role="button"
	tabindex="0"
	ondragover={(e) => { e.preventDefault(); isDragging = true; }}
	ondragleave={() => isDragging = false}
	ondrop={handleDrop}
>
	<svg class="w-10 h-10 text-cyan-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
		<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 16.5V9.75m0 0l-3 3m3-3l3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
	</svg>
	<p class="text-sm font-medium text-slate-700">Drop book files here or tap to browse</p>
	<p class="text-xs text-slate-400">PDF · EPUB · MOBI · AZW3 · CBZ · CBR · TXT</p>
	<input bind:this={inputRef} type="file" multiple accept=".pdf,.epub,.mobi,.azw3,.azw,.cbz,.cbr,.txt,.html,.rtf,.djvu,.fb2" class="hidden" onchange={handleChange} />
</div>
