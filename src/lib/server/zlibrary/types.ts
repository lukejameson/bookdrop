export interface ZLibraryBook {
	id: string;
	isbn: string | null;
	url: string;
	cover: string | null;
	name: string;
	publisher: string | null;
	authors: string[];
	year: string | null;
	language: string | null;
	extension: string | null;
	size: string | null;
	rating: string | null;
	quality: string | null;
}

export interface ZLibraryBookDetail extends ZLibraryBook {
	description: string | null;
	edition: string | null;
	categories: string | null;
	downloadUrl: string | null;
}

export interface ZLibrarySearchResult {
	books: ZLibraryBook[];
	totalPages: number;
	currentPage: number;
}

export interface ZLibraryCredentials {
	email: string;
	password: string;
}
