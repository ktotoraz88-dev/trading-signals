// Vercel serverless function. Keep OPENAI_API_KEY in Vercel Environment Variables.
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Разрешён только POST-запрос.' });
  }
  try {
    const key = process.env.OPENAI_API_KEY;
    if (!key) return res.status(503).json({ error: 'Сервер ещё не настроен: администратору нужно добавить OPENAI_API_KEY в защищённые переменные хостинга.' });
    const { imageDataUrl } = req.body || {};
    if (typeof imageDataUrl !== 'string' || !/^data:image\/jpeg;base64,/.test(imageDataUrl) || imageDataUrl.length > 5_500_000) {
      return res.status(400).json({ error: 'Изображение не подходит или слишком большое. Попробуй более компактный снимок.' });
    }
    const upstream = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        input: [{
          role: 'user',
          content: [
            { type: 'input_text', text: 'Ты помощник по финансовой грамотности. Опиши только то, что действительно видно на изображении графика: тип графика, видимые свечи/оси/подписи/индикаторы, примерную последовательность локальных максимумов и минимумов, возможные области повторных реакций цены и ограничения качества изображения. Разделяй наблюдения и предположения; если значения или элементы нечёткие, прямо скажи об этом. Не делай прогнозов, не называй направление будущего движения, не давай торговых сигналов, советов купить/продать/войти/выйти, не оценивай вероятность прибыли и не упоминай бинарные опционы. Ответь по-русски, структурированно и простыми словами. Если это не график, сообщи об этом.' },
            { type: 'input_image', image_url: imageDataUrl, detail: 'high' }
          ]
        }],
        max_output_tokens: 700
      })
    });
    const data = await upstream.json();
    if (!upstream.ok) {
      const message = data && data.error && data.error.message ? data.error.message : 'Ошибка сервиса распознавания.';
      return res.status(502).json({ error: 'Сервис ИИ не ответил: ' + message });
    }
    const analysis = (data.output || []).flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('\n').trim();
    if (!analysis) return res.status(502).json({ error: 'ИИ не вернул текстовый разбор. Попробуй другое изображение.' });
    return res.status(200).json({ analysis });
  } catch (error) {
    return res.status(500).json({ error: 'Внутренняя ошибка сервера анализа.' });
  }
};
