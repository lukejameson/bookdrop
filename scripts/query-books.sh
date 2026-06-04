#!/bin/bash
# BookDrop query layer — DuckDB queries over zlib + gbooks Parquet files
# Usage: ./scripts/query-books.sh [query-type] [args...]

DB_DIR="/mnt/ssd/books"
DUCKDB="${DUCKDB:-duckdb}"
ZLIB="'${DB_DIR}/zlib_en.parquet'"
GBOOKS="'${DB_DIR}/gbooks_en.parquet'"

case "${1:-help}" in
  lookup-isbn)
    # Lookup a book by ISBN in both datasets
    isbn="${2:?Usage: $0 lookup-isbn <isbn13>}"
    $DUCKDB -c "
      -- Z-Library match
      SELECT 'zlib' as source, zlibrary_id, title, author, year, extension, 
             description IS NOT NULL AND description != '' as has_description
      FROM read_parquet($ZLIB)
      WHERE isbns LIKE '%${isbn}%'
      UNION ALL
      -- Google Books match (for enrichment)
      SELECT 'gbooks' as source, id::bigint as zlibrary_id, title, 
             authors as author, published_date as year, print_type as extension,
             TRUE as has_description
      FROM read_parquet($GBOOKS)
      WHERE isbns LIKE '%${isbn}%'
      ORDER BY source;
    "
    ;;

  author-books)
    # Find all books by an author
    author="${2:?Usage: $0 author-books <author>}"
    limit="${3:-50}"
    $DUCKDB -c "
      SELECT title, year, extension, 
             CASE WHEN description != '' THEN 'yes' ELSE 'no' END as has_desc
      FROM read_parquet($ZLIB)
      WHERE author ILIKE '%${author}%'
      ORDER BY year DESC
      LIMIT ${limit};
    "
    ;;

  similar-by-publisher)
    # Books from the same publisher
    publisher="${2:?Usage: $0 similar-by-publisher <publisher>}"
    limit="${3:-50}"
    $DUCKDB -c "
      SELECT title, author, year, extension
      FROM read_parquet($ZLIB)
      WHERE publisher ILIKE '%${publisher}%'
        AND description != ''
      ORDER BY year DESC
      LIMIT ${limit};
    "
    ;;

  top-publishers)
    # Top publishers by count
    limit="${2:-20}"
    $DUCKDB -c "
      SELECT publisher, count(*) as book_count
      FROM read_parquet($ZLIB)
      WHERE publisher != ''
      GROUP BY publisher
      ORDER BY book_count DESC
      LIMIT ${limit};
    "
    ;;

  enrich)
    # Enrich a specific zlib record with gbooks metadata
    zlib_id="${2:?Usage: $0 enrich <zlibrary_id>}"
    $DUCKDB -c "
      WITH z AS (
        SELECT * FROM read_parquet($ZLIB)
        WHERE zlibrary_id = ${zlib_id}
      ),
      isbn_matches AS (
        SELECT * FROM read_parquet($GBOOKS)
        WHERE isbns != ''
      )
      SELECT z.title, z.author, z.year as z_year, 
             g.page_count, g.published_date,
             g.subtitle, g.print_type
      FROM z
      LEFT JOIN isbn_matches g 
        ON z.isbns != '' 
        AND regexp_matches(z.isbns, replace(g.isbns, ',', '|'))
      LIMIT 1;
    "
    ;;

  search-title)
    # Search by title
    title="${2:?Usage: $0 search-title <title>}"
    limit="${3:-20}"
    $DUCKDB -c "
      SELECT zlibrary_id, title, author, year, extension,
             CASE WHEN description != '' THEN 'yes' ELSE 'no' END as has_desc
      FROM read_parquet($ZLIB)
      WHERE title ILIKE '%${title}%'
      ORDER BY year DESC
      LIMIT ${limit};
    "
    ;;

  stats)
    echo "=== Z-Library English ===" 
    $DUCKDB -c "
      SELECT 
        count(*) as total,
        count(CASE WHEN description != '' THEN 1 END) as with_description,
        count(CASE WHEN isbns != '' THEN 1 END) as with_isbn,
        count(CASE WHEN publisher != '' THEN 1 END) as with_publisher,
        round(avg(length(description))::numeric, 0) as avg_desc_len
      FROM read_parquet($ZLIB);
    "
    echo ""
    echo "=== Google Books English ===" 
    $DUCKDB -c "
      SELECT 
        count(*) as total,
        count(CASE WHEN page_count IS NOT NULL THEN 1 END) as with_pagecount,
        count(CASE WHEN isbns != '' THEN 1 END) as with_isbn,
        count(CASE WHEN published_date IS NOT NULL THEN 1 END) as with_date
      FROM read_parquet($GBOOKS);
    "
    ;;

  help|*)
    echo "Usage: $0 <command> [args...]"
    echo ""
    echo "Commands:"
    echo "  lookup-isbn <isbn13>              Lookup book by ISBN in both datasets"
    echo "  author-books <author> [limit]     Find books by author"
    echo "  similar-by-publisher <pub> [lim]  Books from same publisher"
    echo "  top-publishers [limit]            Top publishers by book count"
    echo "  enrich <zlibrary_id>              Join zlib record with gbooks metadata"
    echo "  search-title <title> [limit]      Search by title"
    echo "  stats                              Summary statistics"
    ;;
esac