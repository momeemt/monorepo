export function formatDate(date: string) {
  const value = new Date(date);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');

  return `${year}/${month}/${day}`;
}

export function PostStatus({ draft }: { draft: boolean }) {
  if (!import.meta.env.DEV) return null;
  return (
    <span className={draft ? 'postStatus draft' : 'postStatus'}>
      {draft ? '下書き' : '公開対象'}
    </span>
  );
}
