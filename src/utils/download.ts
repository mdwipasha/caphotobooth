export function downloadDataUrl(url: string, createdAt = new Date()) {
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = `photobooth-${formatDate(createdAt)}.png`;
	anchor.click();
}

function formatDate(date: Date) {
	const pad = (value: number) => value.toString().padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}-${pad(
		date.getMinutes(),
	)}`;
}
