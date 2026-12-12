# MERIDIAN 専用の軽量モデルを作る（v26.4.2）

ブラウザ内AIの軽量モデル（LFM2.5-350M・約250MB）に、このゲームの質問と答えを追加学習させます。
答えの数字はこれまでどおりゲームのデータ（内蔵アドバイザー）から出します。学習で覚えるのは、資料の読み方・用語・答え方です。

所要時間の目安（RTX 4070・Windows）：準備 20〜30分、学習 10〜20分、変換とアップロード 5分。費用はかかりません。

## 0. 必要なもの

- NVIDIA の GPU（VRAM 8GB 以上。RTX 4070 で確認する想定）と最新のドライバー
- Python 3.11 か 3.12、Node.js 20 以上、Git
- Hugging Face のアカウント（無料）と、書き込みのできるアクセストークン（Settings → Access Tokens → Write）

## 1. 学習データを作る

```powershell
git clone https://github.com/AAA12441/meridian.git
cd meridian
npm ci
$env:TRAIN_DATA="1"; $env:OUT="train/meridian_sft.jsonl"; npx vitest run tests/train_data.test.ts
```

`train/meridian_sft.jsonl`（約2,700件・約5MB）ができます。件数を増やすときは `$env:SEEDS="80"`（標準は40）。

## 2. 学習する（GPU）

```powershell
py -3.12 -m venv .venv-train   # 3.11 でも可（transformers 5・trl 1.x で確認）
.venv-train\Scripts\activate
pip install torch --index-url https://download.pytorch.org/whl/cu128
pip install -r scripts/train/requirements.txt
hf auth login        # 書き込みトークンを貼る（モデルのダウンロードにも使う）
python scripts/train/train.py --data train/meridian_sft.jsonl --out train/out
deactivate
```

最後に、学習に使っていない質問への「学習後」の答えと「お手本」が5件表示されます。数字がお手本と同じか見てください。
`train/out/merged` に学習済みのモデルができます。

## 3. ブラウザ用に変換して置く

変換の道具（MLC LLM）は学習と別の環境に入れます。

```powershell
py -3.12 -m venv .venv-mlc
.venv-mlc\Scripts\activate
pip install --pre -U -f https://mlc.ai/wheels mlc-llm-nightly-cpu mlc-ai-nightly-cpu
pip install huggingface_hub
python scripts/train/convert.py --merged train/out/merged --out train/out/mlc --repo <HFのユーザー名>/meridian-lfm2.5-350m-q4f16_1-MLC
```

- 公式の LFM2.5-350M（MLC版）と重みの形が一致するかを確かめてから、公開リポジトリにアップロードします
- Windows 用の MLC LLM が入らないとき・動かないとき（`SPIRV-Tools.dll` が足りず `RegisterOpAttr` のエラーになる）は、
  同じ計算を numpy で行う `convert_np.py` を使います。MLC LLM は不要です（`pip install numpy torch safetensors huggingface_hub`）

```powershell
python scripts/train/convert_np.py --check-base   # 元のモデルを変換して公式とバイト単位で比べる（184/185 が完全一致・1つが丸めで数バイト違う）
python scripts/train/convert_np.py --merged train/out/merged --out train/out/mlc --repo <HFのユーザー名>/meridian-lfm2.5-350m-q4f16_1-MLC
```
- 最後に表示されるリポジトリ名を Claude に伝えると、ゲームの「軽量」モデルがこのモデルに切り替わります

## しくみ

- 学習データ：`scripts/train/gen_data.ts`。ゲームを40通りのシードで最大200日進め、途中で株を売買・会社を作りながら、
  内蔵アドバイザーに約70種類の言い回しで質問します。入力はブラウザ内AIと同じ形（`src/ui/chat/localPrompt.ts`）。
  答えは内蔵アドバイザーの回答から3〜5文に組み立て、資料にない数字を含むものは除きます（`tests/train_data.test.ts` が検査）
- 内蔵アドバイザーが答えられない質問（ゲームと関係ない質問）は入れません
- 指示文や資料の形（`localPrompt.ts`）を変えたら、データを作り直して学習し直してください
