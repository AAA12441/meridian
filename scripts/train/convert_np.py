"""学習したモデルをブラウザ（WebLLM）用の q4f16_1 に変換する（MLC LLM を使わない版）。

Windows 用の MLC LLM（nightly）は SPIRV-Tools.dll が足りず動かないことがあるので、
mlc_llm convert_weight と同じ計算（group_quantization.py の _quantize）を numpy で行う。

- 公式の mlc-ai/LFM2.5-350M-q4f16_1-MLC の tensor-cache.json と同じ名前・形・並び・シャードに書く
- mlc-chat-config.json とトークナイザーは公式のものをそのまま使う
- --check-base を付けると、学習前の元モデルを変換して公式の重みとバイト単位で比べる（この変換が正しいかの確認）

  python scripts/train/convert_np.py --merged train/out/merged --out train/out/mlc
  python scripts/train/convert_np.py --check-base
  python scripts/train/convert_np.py --merged train/out/merged --out train/out/mlc --repo <ユーザー名>/meridian-lfm2.5-350m-q4f16_1-MLC
"""
import argparse
import glob
import hashlib
import json
import shutil
import sys
from pathlib import Path

import numpy as np
from huggingface_hub import HfApi, snapshot_download
from safetensors import safe_open

OFFICIAL = "mlc-ai/LFM2.5-350M-q4f16_1-MLC"
BASE = "LiquidAI/LFM2.5-350M"
GROUP = 32  # q4f16_1：32個ずつ・4bit・uint32 に8個
MAX_INT = 7


def load_hf(path: str) -> dict:
    """safetensors を float16 の numpy 配列で読む（bf16 → f32 → f16）"""
    import torch

    out = {}
    for f in sorted(glob.glob(str(Path(path) / "*.safetensors"))):
        with safe_open(f, "pt") as s:
            for k in s.keys():
                out[k] = s.get_tensor(k).to(torch.float32).numpy().astype(np.float16)
    return out


def quantize(w: np.ndarray):
    """mlc_llm GroupQuantize._quantize と同じ計算（float16 のまま。最後の軸で32個ずつ）"""
    w = w.astype(np.float16)
    n, k = w.shape
    g = w.reshape(n, k // GROUP, GROUP)
    max_abs = np.abs(g).max(axis=2)
    scale = (max_abs / np.float16(MAX_INT)).astype(np.float16)
    q = np.round((g / scale[:, :, None]).astype(np.float16) + np.float16(MAX_INT))
    q = np.clip(q, 0, 2 * MAX_INT).astype(np.uint32).reshape(n, k // 8, 8)
    packed = np.zeros((n, k // 8), dtype=np.uint32)
    for j in range(8):
        packed |= q[:, :, j] << np.uint32(4 * j)
    return packed, scale


def mlc_params(hf: dict) -> dict:
    """HF の名前・形を MLC（公式の LFM2 変換）の名前・形にする"""
    out = {}
    quant = {}
    for k, v in hf.items():
        if not k.startswith("model."):
            continue
        p = k[: -len(".weight")] if k.endswith(".weight") else k
        if ".feed_forward.w1" in k or ".feed_forward.w3" in k:
            if ".w1" in k:
                base = p.replace(".w1", "")
                quant[base + ".gate_up_proj"] = np.concatenate([v, hf[k.replace(".w1", ".w3")]], axis=0)
            continue
        if ".feed_forward.w2" in k:
            quant[p.replace(".w2", ".down_proj")] = v
            continue
        if ".self_attn.q_proj" in k:
            b = p.replace(".q_proj", "")
            quant[b + ".qkv_proj"] = np.concatenate([v, hf[k.replace("q_proj", "k_proj")], hf[k.replace("q_proj", "v_proj")]], axis=0)
            continue
        if ".self_attn.k_proj" in k or ".self_attn.v_proj" in k:
            continue
        if v.ndim == 2:  # 埋め込み・その他の線形層
            quant[p] = v
        else:
            out[k] = v
    for name, w in quant.items():
        out[name + ".q_weight"], out[name + ".q_scale"] = quantize(w)
    return out


def write(params: dict, off: Path, out: Path):
    """公式の tensor-cache.json と同じ並び・シャード・位置で書き、md5 を付け直す"""
    tc_name = "tensor-cache.json" if (off / "tensor-cache.json").exists() else "ndarray-cache.json"
    tc = json.load(open(off / tc_name, encoding="utf-8"))
    used = set()
    for shard in tc["records"]:
        buf = bytearray(shard["nbytes"])
        for r in shard["records"]:
            a = params.get(r["name"])
            if a is None:
                sys.exit(f"変換した重みに {r['name']} がありません")
            if list(a.shape) != r["shape"] or str(a.dtype) != r["dtype"]:
                sys.exit(f"{r['name']} の形が公式と違います：{a.shape} {a.dtype} / 公式 {r['shape']} {r['dtype']}")
            b = np.ascontiguousarray(a).tobytes()
            assert len(b) == r["nbytes"]
            buf[r["byteOffset"] : r["byteOffset"] + len(b)] = b
            used.add(r["name"])
        (out / shard["dataPath"]).write_bytes(buf)
        shard["md5sum"] = hashlib.md5(buf).hexdigest()
    extra = set(params) - used
    if extra:
        sys.exit(f"公式にない重みがあります：{sorted(extra)[:10]}")
    json.dump(tc, open(out / tc_name, "w", encoding="utf-8"), indent=2)
    return tc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--merged", default="train/out/merged")
    ap.add_argument("--out", default="train/out/mlc")
    ap.add_argument("--repo", help="アップロード先。省略すると変換だけ")
    ap.add_argument("--check-base", action="store_true", help="元モデルを変換して公式とバイト単位で比べる")
    a = ap.parse_args()

    off = Path(snapshot_download(OFFICIAL))
    src = snapshot_download(BASE) if a.check_base else a.merged
    out = Path("train/out/mlc_base_check" if a.check_base else a.out)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    params = mlc_params(load_hf(src))
    tc = write(params, off, out)
    print(f"変換しました：{out}（{len(params)}個の重み。名前・形・型は公式と一致）")

    if a.check_base:
        same = total = 0
        for shard in tc["records"]:
            mine = (out / shard["dataPath"]).read_bytes()
            theirs = (off / shard["dataPath"]).read_bytes()
            for r in shard["records"]:
                s, e = r["byteOffset"], r["byteOffset"] + r["nbytes"]
                total += 1
                if mine[s:e] == theirs[s:e]:
                    same += 1
                else:
                    x = np.frombuffer(mine[s:e], np.uint8)
                    y = np.frombuffer(theirs[s:e], np.uint8)
                    print(f"  違い {r['name']}：{(x != y).mean() * 100:.4f}% のバイト")
        print(f"公式と完全に一致した重み：{same}/{total}")
        return

    for f in off.iterdir():
        if f.name.startswith("mlc-chat-config") or f.name.startswith("tokenizer"):
            shutil.copy(f, out / f.name)

    if a.repo:
        api = HfApi()
        api.create_repo(a.repo, repo_type="model", private=False, exist_ok=True)
        api.upload_folder(folder_path=str(out), repo_id=a.repo, repo_type="model", commit_message="MERIDIAN 専用の軽量モデル")
        print(f"アップロードしました：https://huggingface.co/{a.repo}")


if __name__ == "__main__":
    main()
