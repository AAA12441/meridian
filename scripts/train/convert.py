"""学習したモデルをブラウザ（WebLLM）用に変換して、Hugging Face に置く（v26.4.2）。

  python scripts/train/convert.py --merged train/out/merged --out train/out/mlc --repo <あなたのHFユーザー名>/meridian-lfm2.5-350m-q4f16_1-MLC

- 重みの変換は mlc_llm convert_weight（q4f16_1。公式の LFM2.5-350M と同じ量子化）
- mlc-chat-config.json とトークナイザーは公式の MLC 版をそのまま使う（会話の形・実行用プログラムを公式と同じにするため。新たなコンパイルは不要）
- 変換した重みの名前と形が公式と一致するかを確かめてからアップロードする
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

from huggingface_hub import HfApi, snapshot_download

OFFICIAL = "mlc-ai/LFM2.5-350M-q4f16_1-MLC"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--merged", default="train/out/merged")
    ap.add_argument("--out", default="train/out/mlc")
    ap.add_argument("--repo", required=False, help="アップロード先（例 yourname/meridian-lfm2.5-350m-q4f16_1-MLC）。省略すると変換だけ")
    a = ap.parse_args()
    out = Path(a.out)
    if out.exists():
        shutil.rmtree(out)

    # 1. 重みの変換（CPU で動く）
    subprocess.run([sys.executable, "-m", "mlc_llm", "convert_weight", a.merged, "--quantization", "q4f16_1", "--device", "cpu", "-o", str(out)], check=True)

    # 2. 公式の設定とトークナイザーを使う
    off = Path(snapshot_download(OFFICIAL, allow_patterns=["mlc-chat-config.json", "tokenizer*", "*.jinja", "vocab*", "merges*", "tensor-cache.json", "ndarray-cache.json"]))
    for f in off.iterdir():
        if f.name in ("tensor-cache.json", "ndarray-cache.json"):
            continue
        shutil.copy(f, out / f.name)

    # 3. 重みの名前・形・型が公式と同じか（違うと、公式の実行用プログラムで動かない）
    def recs(p: Path):
        name = "tensor-cache.json" if (p / "tensor-cache.json").exists() else "ndarray-cache.json"
        d = json.load(open(p / name, encoding="utf-8"))
        return {r["name"]: (tuple(r["shape"]), r["dtype"]) for rec in d["records"] for r in rec["records"]}
    mine, theirs = recs(out), recs(off)
    diff = sorted(set(mine.items()) ^ set(theirs.items()))
    if diff:
        print("公式の重みと形が一致しません：", diff[:10])
        sys.exit(1)
    print(f"変換しました：{out}（{len(mine)}個の重み。公式と一致）")

    # 4. アップロード（公開リポジトリ。ゲームはここから読み込む）
    if a.repo:
        api = HfApi()
        api.create_repo(a.repo, repo_type="model", private=False, exist_ok=True)
        api.upload_folder(folder_path=str(out), repo_id=a.repo, repo_type="model", commit_message="MERIDIAN 専用の軽量モデル")
        print(f"アップロードしました：https://huggingface.co/{a.repo}")
        print("このリポジトリ名を Claude に伝えてください（ゲームの GAME_MODEL_REPO に入れます）")


if __name__ == "__main__":
    main()
