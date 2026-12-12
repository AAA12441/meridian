"""ゲーム専用モデル（ブラウザ内AI・軽量）の学習（v26.4.2）。

LFM2.5-350M に LoRA で追加学習し、元のモデルに合体して保存する。
入力は gen_data.ts が作った JSONL（{"messages": [...], "meta": {...}}）。

  python scripts/train/train.py --data train/meridian_sft.jsonl --out train/out

RTX 4070（12GB）で約2,700件・2周なら10〜20分の目安。
"""
import argparse
import inspect
import json
import random

import torch
from datasets import Dataset
from peft import LoraConfig
from transformers import AutoModelForCausalLM, AutoTokenizer
from trl import SFTConfig, SFTTrainer

BASE = "LiquidAI/LFM2.5-350M"


def load(path: str):
    rows = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    # 最後の答えだけを学ぶ（資料と質問は覚えさせない）
    return [{"prompt": r["messages"][:-1], "completion": r["messages"][-1:]} for r in rows]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="train/meridian_sft.jsonl")
    ap.add_argument("--out", default="train/out")
    ap.add_argument("--epochs", type=float, default=2)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--batch", type=int, default=4)
    ap.add_argument("--max-len", type=int, default=1536)
    a = ap.parse_args()

    assert torch.cuda.is_available(), "GPU（CUDA）が見つかりません。README の PyTorch の入れ方を確認してください"
    rows = load(a.data)
    random.Random(0).shuffle(rows)
    n_eval = max(20, len(rows) // 20)
    train, evals = rows[n_eval:], rows[:n_eval]
    print(f"学習 {len(train)}件・確認用 {len(evals)}件")

    tok = AutoTokenizer.from_pretrained(BASE)
    # transformers 5 は Hub の高速カーネルを標準で使うが、triton が要り Windows では動かないので切る
    model = AutoModelForCausalLM.from_pretrained(BASE, dtype=torch.bfloat16, use_kernels=False)
    # transformers 5 では warmup_ratio が廃止され、割合も warmup_steps（0〜1の小数）で指定する
    warmup = {"warmup_ratio": 0.05} if "warmup_ratio" in inspect.signature(SFTConfig.__init__).parameters else {"warmup_steps": 0.05}
    cfg = SFTConfig(
        output_dir=f"{a.out}/lora",
        num_train_epochs=a.epochs,
        learning_rate=a.lr,
        lr_scheduler_type="cosine",
        **warmup,
        per_device_train_batch_size=a.batch,
        per_device_eval_batch_size=a.batch,
        gradient_accumulation_steps=max(1, 16 // a.batch),
        max_length=a.max_len,
        bf16=True,
        logging_steps=10,
        eval_strategy="epoch",
        save_strategy="no",
        completion_only_loss=True,
        report_to=[],
    )
    lora = LoraConfig(r=a.rank, lora_alpha=a.rank * 2, lora_dropout=0.05, target_modules="all-linear", task_type="CAUSAL_LM")
    tr = SFTTrainer(model=model, args=cfg, train_dataset=Dataset.from_list(train), eval_dataset=Dataset.from_list(evals), processing_class=tok, peft_config=lora)
    tr.train()

    # LoRA を元のモデルに合体して保存（ブラウザ用の変換はこの合体したモデルから）
    merged = tr.model.merge_and_unload()
    merged.save_pretrained(f"{a.out}/merged", safe_serialization=True)
    tok.save_pretrained(f"{a.out}/merged")
    print(f"保存しました：{a.out}/merged")

    # 確認：学習に使っていない質問に答えさせる
    merged.eval()
    for r in evals[:5]:
        # transformers 5 は辞書で返すので、どちらでも動くよう input_ids を取り出す
        enc = tok.apply_chat_template(r["prompt"], add_generation_prompt=True, return_tensors="pt", return_dict=True)
        ids = enc["input_ids"].to(merged.device)
        with torch.no_grad():
            o = merged.generate(ids, max_new_tokens=300, do_sample=False)
        q = r["prompt"][-1]["content"].split("質問：")[-1]
        print("\n質問：", q)
        print("学習後：", tok.decode(o[0][ids.shape[1]:], skip_special_tokens=True).strip())
        print("お手本：", r["completion"][0]["content"])


if __name__ == "__main__":
    main()
