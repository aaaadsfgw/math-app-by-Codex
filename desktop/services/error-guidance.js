function example(label, value) {
  return Object.freeze({ label, value });
}

function guide(title, hint, examples = []) {
  return Object.freeze({
    title,
    hint,
    examples: Object.freeze(examples),
  });
}

/**
 * Returns user-friendly correction guidance for common input, syntax, or
 * scope failures without guessing or mutating the user's mathematics.
 */
export function buildErrorGuidance(message, inputText = "") {
  const error = typeof message === "string" ? message.trim() : "";
  const input = typeof inputText === "string" ? inputText.trim() : "";
  if (!error) return null;

  if (/クリップボードにテキストの問題がありません|数式を入力してください/u.test(error)) {
    return guide(
      "入力のヒント",
      "計算したい数式をコピーしてからショートカットを押すか、下の入力欄に数式を入力してください。",
      [
        example("二次方程式", "2x^2-7x+3=0"),
        example("展開", "(x+2)(x-3) を展開せよ"),
        example("微分", "f(x)=sin(3x^2) を微分せよ"),
      ],
    );
  }

  if (/クリップボード.*変わ|上書きを中止/u.test(error)) {
    return guide(
      "クリップボード保護が働きました",
      "計算中に別のコピー操作があったため自動上書きを中止しました。画面の「解答をコピー」ボタンから取得できます。",
    );
  }

  if (/制限時間/u.test(error)) {
    return guide(
      "計算がタイムアウトしました",
      "10秒以内に完了しなかったため中断しました。式を短く分けるか、展開前のシンプルな形で試してください。",
    );
  }

  if (/べき乗|指数|省略|構造.*失|x2|暗黙/u.test(error) || /\b[a-zA-Z]\d+(?!\s*[=<>])/u.test(input)) {
    return guide(
      "乗算や指数の書き方を確認してください",
      "2乗などの指数は ^ を明記し、分母のまとまりはカッコ ( ) で囲んでください。誤計算を防ぐため自動推測は行いません。",
      [
        example("2乗の表記", "x^2-5x+6=0"),
        example("分母のカッコ", "1/(2x)"),
        example("掛け算の明示", "(x+1)^2"),
      ],
    );
  }

  if (/分母|スラッシュ|割り算|1\/2x/u.test(error) || /\/\s*\d+\s*[a-zA-Z]|\/\s*[a-zA-Z]\s*\(/u.test(input)) {
    return guide(
      "分数の区切りをカッコで明示してください",
      "1/2x のような表記は解釈が分かれるため停止します。分母の範囲をカッコで囲むと計算できます。",
      [
        example("分母に 2x", "1/(2x) = 3"),
        example("係数 1/2", "(1/2)*x = 3"),
        example("積の分母", "1/(x*(x+1)) > 0"),
      ],
    );
  }

  if (/括弧|カッコ/u.test(error)) {
    return guide(
      "カッコの対応を確認してください",
      "( と ) の数が合っているか、式の途中で途切れていないか確認してください。",
      [
        example("カッコの例", "3*(x+2) = 15"),
        example("関数のカッコ", "sin(3*x^2) を微分せよ"),
      ],
    );
  }

  if (/等式.*1つ|連立/u.test(error)) {
    return guide(
      "連立方程式の入力形式",
      "2元連立一次方程式（x, y や a, b など2変数）は、2本の式をカンマ「,」または改行で区切って入力してください。",
      [
        example("2元連立一次", "x+y=3, x-y=1"),
        example("a, b の連立", "a+b=3, a-b=1"),
      ],
    );
  }

  if (/対数|log/iu.test(error) || /\blog/iu.test(input)) {
    return guide(
      "対数方程式の書き方",
      "底は log_2(x) のように下線で指定し、引数は必ずカッコ ( ) で囲んでください。自然対数は ln(x) または log(x) が使えます。",
      [
        example("底つき対数", "log_2(x-1)+log_2(x+1)=3"),
        example("自然対数", "ln(x)=0"),
      ],
    );
  }

  if (/定積分|積分|∫/u.test(error) || /∫|積分/u.test(input)) {
    return guide(
      "積分の書き方",
      "定積分は ∫_下端^上端 式 dx または日本語形式で指定できます。不定積分は ∫ 式 dx と入力してください。",
      [
        example("不定積分", "∫ 2*x*cos(x^2) dx"),
        example("定積分", "∫_0^1 x^2 dx"),
        example("日本語指定", "0から1まで x^2 を定積分せよ"),
      ],
    );
  }

  if (/極限|lim/iu.test(error) || /\blim|極限/iu.test(input)) {
    return guide(
      "極限の書き方",
      "lim_(x->a) 式 の形式で近づける点や +∞ / -∞ を指定してください（有理関数に対応しています）。",
      [
        example("有限点の極限", "lim_(x->1) (x^2-1)/(x-1)"),
        example("片側極限", "lim_(x->1+) 1/(x-1)"),
        example("無限大の極限", "lim_(x->+∞) (2x^2+1)/(x^2-3)"),
      ],
    );
  }

  if (/指示|計算せよ|曖昧/u.test(error)) {
    return guide(
      "操作を具体的に指定してください",
      "「展開せよ」「因数分解せよ」「解け」「微分せよ」「積分せよ」など操作を明記するか、単純な計算式だけを入力してください。",
      [
        example("展開", "(x+2)(x-3) を展開せよ"),
        example("因数分解", "x^2-5x+6 を因数分解せよ"),
        example("単純計算", "2/3+1/4"),
      ],
    );
  }

  if (/対応|未対応|ソルバー|簡約|検証済み/u.test(error)) {
    return guide(
      "現在の対応形式を確認してください",
      "図形問題や長い文章題、未対応の関数・高次式は推測せず停止します。対応している計算形式の例を試せます。",
      [
        example("二次方程式", "2x^2-7x+3=0"),
        example("有理不等式", "1/(x-1)>0"),
        example("微分", "f(x)=sin(3x^2) を微分せよ"),
        example("定積分", "∫_0^1 x^2 dx"),
      ],
    );
  }

  return guide(
    "入力形式を確認してください",
    "数式の記号やカッコ、日本語の指示文の区切りを確認して再度お試しください。",
    [
      example("方程式", "2x^2-7x+3=0"),
      example("式計算", "(x+2)(x-3) を展開せよ"),
    ],
  );
}
