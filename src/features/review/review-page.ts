/** A revisar, on Início, lists this many transactions per page. */
export const REVIEW_PAGE_SIZE = 8;

export const reviewPageHref = (page: number) => (page > 1 ? `/?revisar=${page}` : "/");
