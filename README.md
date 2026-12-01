<div align="center">

# LexDesk

**Бесплатные сверхлёгкие живые адаптивные обои для Windows 10/11**

Обои, которые подстраиваются под ваши значки на рабочем столе в реальном времени — **13 студийных сцен WebGL2 / 3D**, конструктор тем из ваших фото/видео и полная открытость кода.

<p>
  <a href="https://github.com/simpl-ai-labs/LexDesk/releases/latest">
    <img src="https://img.shields.io/badge/Скачать-LexDesk%20v1.0.0%20Portable%20(~12%20МБ)-2ea44f?style=for-the-badge&logo=windows" alt="Скачать LexDesk v1.0.0 Portable">
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D6?style=flat-square&logo=windows" alt="Windows 10/11 x64">
  <img src="https://img.shields.io/badge/Сцены-13%20WebGL2%20%2F%203D-6f42c1?style=flat-square" alt="13 WebGL2/3D тем">
  <img src="https://img.shields.io/badge/Нагрузка%20под%20окнами-0%25%20CPU%2FGPU-00b894?style=flat-square" alt="0% CPU под окнами">
  <img src="https://img.shields.io/badge/ОЗУ%20(4%20монитора)-~150%20МБ-0984e3?style=flat-square" alt="~150 МБ ОЗУ">
  <a href="https://github.com/simpl-ai-labs/LexDesk/actions/workflows/release.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/simpl-ai-labs/LexDesk/release.yml?style=flat-square&label=GitHub%20Actions" alt="GitHub Actions">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/Лицензия-GNU%20GPL%20v3.0-f39c12?style=flat-square" alt="GNU GPL v3.0">
  </a>
</p>

<br>

<img src="docs/screenshots/maldives.png" alt="LexDesk — Мальдивы: коралловые островки автоматически огибают значки рабочего стола" width="100%">

<sub><i>Сцена «Мальдивы»: значки на рабочем столе автоматически собираются в коралловые островки с пальмами, рыбками и черепахами. Перетащите любой ярлык — и береговая линия плавно перестроится на лету.</i></sub>

</div>

---

## Почему LexDesk

| Возможность | Как работает в LexDesk |
| :--- | :--- |
| **Лёгкость на 4 мониторах** | ~140–180 МБ общей ОЗУ (`CoreWebView2MemoryUsageTargetLevel.Low`), общий пул процессов |
| **Умная автопауза** | **0% нагрузки CPU/GPU** на любом мониторе, перекрытом развёрнутым окном или игрой |
| **Адаптация под значки** | Пейзажи сами огибают ваши файлы островками, облаками или стеклянными капсулами |
| **Никакой установки** | Архив **~12 МБ** — распакуйте в любую папку и запустите `LexDesk.exe` |
| **Честный Open-Source** | Полностью открытый код (`GNU GPL v3.0`), без подписок, телеметрии и скрытых служб |

---

## Галерея живых сцен

| Живой флюид · WebGL (реакция на мышь) | Озеро (акварельные островки и облака) |
| :---: | :---: |
| ![Живой флюид](docs/screenshots/gh-fluid.png) | ![Озеро](docs/screenshots/lake.png) |

| Океан (парусники и яхты в облаках) | Небо (автосмена дня, заката и ночи) |
| :---: | :---: |
| ![Океан](docs/screenshots/ocean.png) | ![Небо на закате](docs/screenshots/sky-dusk.png) |

<div align="center">
  <img src="docs/screenshots/gh-clouds.png" alt="Объёмные 3D-облака" width="76%">
  <br>
  <sub><i>Объёмные 3D-облака с солнечными лучами и параллаксом от курсора (Three.js + Vanta)</i></sub>
</div>

---

## Что внутри (13 готовых сцен + конструктор своих тем)

- **Природа и адаптация под значки (6 тем):** *Луг* (акварельные облака, котёнок и мальчик со змеем), *Пляж*, *Мальдивы* (лагуна, рифы, рыбки и черепахи), *Озеро*, *Небо* (день / закат / ночь по часам ПК), *Океан* (парусники и яхты с пенным следом).
- **Коллекция WebGL2 & Three.js 3D (7 тем):** *Живой флюид · WebGL*, *Объёмные 3D-облака*, *Океанские 3D-волны*, *3D-стая птиц*, *Шёлковый туман*, *Космическое гало*, *Созвездия 3D*.
- **Свои темы за 10 секунд:** загрузите любое фото или видео (`.png`, `.jpg`, `.mp4`, `.webm`) в конструкторе — или импортируйте готовый HTML/ZIP-пакет (`deskland.json`).
- **Интерактивный режим и экспорт:** кликайте по пустому месту стола (круги по воде, стайки рыбок, всплески флюида) и делитесь красивыми снимками/видео рабочего стола с автоматическим скрытием личных имён файлов.

---

## Скачать и запустить в 1 клик

1. Перейдите в раздел релизов: 👉 **[LexDesk Releases (последняя версия)](https://github.com/simpl-ai-labs/LexDesk/releases/latest)**
2. Скачайте **`LexDesk-Portable-v1.0.0.zip`** (~12 МБ).
3. Распакуйте архив в любую папку и запустите **`LexDesk\LexDesk.exe`**.

> Если на старой сборке Windows 10 не установлен встроенный *Microsoft Edge WebView2 Runtime*, программа сама предупредит и откроет официальную страницу Microsoft для установки в 1 клик.

---

## Как проверить безопасность за 10 секунд

1. **Прозрачная автосборка на серверах GitHub:** архив в [Releases](https://github.com/simpl-ai-labs/LexDesk/releases/latest) собирается автоматически на чистой виртуальной машине **GitHub Actions** (`windows-latest`) напрямую из исходного кода этого репозитория ([`.github/workflows/release.yml`](.github/workflows/release.yml)) — без ручной сборки на стороннем ПК.
2. **Сверка SHA-256:** рядом с архивом лежит файл `LexDesk-Portable.sha256.txt` — проверить совпадение можно одной командой PowerShell:
   ```powershell
   Get-FileHash .\LexDesk-Portable-v1.0.0.zip -Algorithm SHA256
   ```
3. **Собрать самому из исходников за 2 секунды:** компилятор C# уже встроен в Windows (.NET Framework 4.8 `csc.exe`), Visual Studio и сторонние SDK не нужны:
   ```powershell
   powershell -ExecutionPolicy Bypass -File host\build.ps1
   Start-Process host\bin\LexDesk.exe
   ```

---

## Управление из командной строки

- `LexDesk.exe --settings` — открыть окно тем и настроек
- `LexDesk.exe --menu` — открыть меню системного трея у курсора
- `LexDesk.exe --autostart` — тихий запуск в фоне (без перехвата фокуса)
- `LexDesk.exe --exit` — штатно завершить работу и вернуть обычные обои Windows

---

## Лицензия и атрибуция

LexDesk — независимый открытый проект (`GNU GPL v3.0`), основанный на открытой версии Deskland Preview ([`BLEZZ0102/Deskland`](https://github.com/BLEZZ0102/Deskland)). Название и логотип Deskland принадлежат их авторам; LexDesk не является официальной сборкой и не связан с проектом Deskland.

Полный текст лицензии — в [`LICENSE`](LICENSE), уведомления об изменениях — в [`NOTICE`](NOTICE), сторонние компоненты (включая WebGL Fluid, Vanta.js, Three.js и Microsoft Edge WebView2) — в [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).

---

<div align="center">

Автор: **Алексей Иванов** · подарок читателям канала **[«Проще с AI»](https://t.me/simpl_ai)**

</div>
