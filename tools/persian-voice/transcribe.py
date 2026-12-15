# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["faster-whisper>=1.1,<2"]
# ///
"""Run with uv run transcribe.py [audio_file] [--model small]."""

import argparse
import sys
from itertools import count
from pathlib import Path


def choose_file():
    from tkinter import Tk, filedialog

    root = Tk()
    root.withdraw()
    try:
        return filedialog.askopenfilename(title="انتخاب فایل صوتی")
    finally:
        root.destroy()


def save_text(source, text):
    for i in count(1):
        suffix = "" if i == 1 else f"-{i}"
        target = source.with_name(f"{source.stem}.fa{suffix}.txt")
        try:
            with target.open("x", encoding="utf-8") as file:
                file.write(text + "\n")
            return target
        except FileExistsError:
            continue


def main():
    parser = argparse.ArgumentParser(description="تبدیل صدای فارسی به متن")
    parser.add_argument("audio", nargs="?")
    parser.add_argument("--model", default="base", choices=["tiny", "base", "small", "medium"])
    args = parser.parse_args()
    selected = args.audio or choose_file()
    if not selected:
        return 0
    source = Path(selected).absolute()
    if not source.is_file():
        parser.error(f"فایل پیدا نشد — {source}")

    from faster_whisper import WhisperModel
    from faster_whisper.utils import download_model
    from huggingface_hub.errors import LocalEntryNotFoundError

    try:
        cached = Path(download_model(args.model, local_files_only=True))
    except LocalEntryNotFoundError:
        cached = None
    if not cached or not all((cached / name).is_file() for name in
                             ("model.bin", "config.json", "tokenizer.json", "vocabulary.txt")):
        print("در حال دانلود مدل برای اولین اجرا...", file=sys.stderr)
        cached = download_model(args.model)
    print("در حال تبدیل صدا به متن...", file=sys.stderr)
    model = WhisperModel(str(cached), device="cpu", compute_type="int8")
    segments, _ = model.transcribe(
        str(source), language="fa", beam_size=1, vad_filter=True,
        condition_on_previous_text=False,
    )
    lines = []
    for segment in segments:
        line = segment.text.strip()
        if line:
            print(line, flush=True)
            lines.append(line)
    if not lines:
        print("گفتاری تشخیص داده نشد.", file=sys.stderr)
        return 1
    target = save_text(source, "\n".join(lines))
    print(f"متن ذخیره شد — {target}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print(f"خطا — {error}", file=sys.stderr)
        sys.exit(1)
