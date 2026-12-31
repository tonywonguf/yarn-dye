// Gives them a file: the share sheet of the phone, or a download.
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const canShare = (file) => !!navigator.canShare && navigator.canShare({ files: [file] });
// The phone shows its own sheet now, and the user can close it: do not wait for its end.
export const shareFile = (file, title) => void navigator.share({ files: [file], title }).catch(() => {});
