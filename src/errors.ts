import type { Translate } from "./ui";
const labels: Record<string, [string, string, string]> = {
    remoteChanged: [
        "Remote catalog changed. Reload before editing.",
        "Удалённый каталог изменён. Обновите его перед правкой.",
        "Віддалений каталог змінено. Оновіть його перед змінами.",
    ],
    provider: [
        "Service unavailable. Check the connection and credentials.",
        "Сервис недоступен. Проверьте подключение и ключи.",
        "Сервіс недоступний. Перевірте підключення та ключі.",
    ],
    crop: ["Check the photo crop.", "Проверьте границы кадра.", "Перевірте межі кадру."],
    document: [
        "Check the document name, format, size and contents.",
        "Проверьте имя, формат, размер и содержимое документа.",
        "Перевірте назву, формат, розмір і вміст документа.",
    ],
    documentDestination: [
        "Keep the file extension and save outside the library.",
        "Сохраните файл вне библиотеки с исходным расширением.",
        "Збережіть файл поза бібліотекою з початковим розширенням.",
    ],
    organizer: [
        "Check the organizer dimensions and unique locations.",
        "Проверьте размеры органайзера и уникальность мест хранения.",
        "Перевірте розміри органайзера й унікальність місць зберігання.",
    ],
    date: ["Check the date.", "Проверьте дату.", "Перевірте дату."],
    link: [
        "Enter an HTTP or HTTPS link.",
        "Введите ссылку HTTP или HTTPS.",
        "Введіть посилання HTTP або HTTPS.",
    ],
    noFile: [
        "File or folder not found. Check the drive and path.",
        "Файл или папка не найдены. Проверьте диск и путь.",
        "Файл або папку не знайдено. Перевірте диск і шлях.",
    ],
    access: [
        "Check access to the selected folder.",
        "Проверьте права доступа к выбранной папке.",
        "Перевірте права доступу до вибраної папки.",
    ],
    exists: [
        "Choose a new filename. This file already exists.",
        "Выберите другое имя. Такой файл уже есть.",
        "Виберіть інше ім’я. Такий файл уже існує.",
    ],
    space: [
        "Free up disk space and try again.",
        "Освободите место на диске и повторите попытку.",
        "Звільніть місце на диску та повторіть спробу.",
    ],
    emptyFolder: ["Choose an empty folder.", "Выберите пустую папку.", "Виберіть порожню папку."],
    invalidLibrary: [
        "Select a DIYCat library folder containing catalog.sqlite3.",
        "Выберите папку библиотеки DIYCat с файлом catalog.sqlite3.",
        "Виберіть папку бібліотеки DIYCat із файлом catalog.sqlite3.",
    ],
    differentLibrary: [
        "This folder contains a different library. Open the intended library again.",
        "В этой папке другая библиотека. Заново откройте нужную библиотеку.",
        "У цій папці інша бібліотека. Знову відкрийте потрібну бібліотеку.",
    ],
    libraryVersion: [
        "This version of DIYCat cannot open this library format.",
        "Эта версия DIYCat не поддерживает формат библиотеки.",
        "Ця версія DIYCat не підтримує формат бібліотеки.",
    ],
    libraryMissing: [
        "Reconnect the drive and open the library again.",
        "Подключите диск и откройте библиотеку заново.",
        "Під’єднайте диск і знову відкрийте бібліотеку.",
    ],
    busy: [
        "The library is busy. Try again shortly.",
        "Библиотека занята. Попробуйте чуть позже.",
        "Бібліотека зайнята. Спробуйте трохи пізніше.",
    ],
    stale: [
        "The record changed. Refresh the library and review your edits.",
        "Запись изменилась. Обновите библиотеку и проверьте правки.",
        "Запис змінився. Оновіть бібліотеку та перевірте зміни.",
    ],
    settings: [
        "Check ~/.config/diycat/settings.toml and restart DIYCat.",
        "Проверьте ~/.config/diycat/settings.toml и перезапустите DIYCat.",
        "Перевірте ~/.config/diycat/settings.toml і перезапустіть DIYCat.",
    ],
    backupLocation: [
        "Choose a backup folder outside the library.",
        "Выберите папку резервных копий за пределами библиотеки.",
        "Виберіть папку резервних копій за межами бібліотеки.",
    ],
    destination: [
        "Choose a different destination without a DIYCat Library subfolder.",
        "Выберите другую папку без подпапки DIYCat Library.",
        "Виберіть іншу папку без підпапки DIYCat Library.",
    ],
    backupPolicy: [
        "Check the backup time and number of copies.",
        "Проверьте время и количество резервных копий.",
        "Перевірте час і кількість резервних копій.",
    ],
    archive: [
        "The backup could not be verified. Select a different DIYCat ZIP.",
        "Не удалось проверить копию. Выберите другой ZIP-архив DIYCat.",
        "Не вдалося перевірити копію. Виберіть інший ZIP-архів DIYCat.",
    ],
    damaged: [
        "Database integrity check failed. Restore a verified backup.",
        "Проверка базы не пройдена. Восстановите проверенную копию.",
        "Перевірка бази не пройдена. Відновіть перевірену копію.",
    ],
    image: [
        "Choose a valid PNG, JPEG or WebP image up to 36 MiB.",
        "Выберите исправное изображение PNG, JPEG или WebP до 36 МиБ.",
        "Виберіть справне зображення PNG, JPEG або WebP до 36 МіБ.",
    ],
    photos: [
        "Photo files changed or are damaged. Check photos again.",
        "Фотографии изменились или повреждены. Повторите проверку фотографий.",
        "Фотографії змінилися або пошкоджені. Повторіть перевірку фотографій.",
    ],
    stock: [
        "Insufficient stock for this change.",
        "Недостаточно компонентов на складе для этой операции.",
        "Для цієї операції бракує компонентів на складі.",
    ],
    componentLinks: [
        "Remove links in projects, purchases and expenses first.",
        "Сначала удалите связи с проектами, закупками и списаниями.",
        "Спочатку видаліть зв’язки з проєктами, закупівлями та списаннями.",
    ],
    projectLinks: [
        "An expense still refers to this project.",
        "На проект ссылается списание.",
        "На проєкт посилається списання.",
    ],
    moveFirst: [
        "Move subcategories and components first.",
        "Сначала переместите подкатегории и компоненты.",
        "Спочатку перемістіть підкатегорії та компоненти.",
    ],
    tree: [
        "The category tree changed. Check the destination again.",
        "Дерево категорий изменилось. Проверьте место назначения.",
        "Дерево категорій змінилося. Перевірте місце призначення.",
    ],
    cycle: [
        "A category cannot belong to its own branch.",
        "Категорию нельзя переместить внутрь её ветки.",
        "Категорію не можна перемістити всередину її гілки.",
    ],
    categoryName: [
        "A category with this name already exists under this parent.",
        "В этой папке уже есть категория с таким названием.",
        "У цій папці вже є категорія з такою назвою.",
    ],
    name: ["Enter a name.", "Введите название.", "Введіть назву."],
    part: [
        "Check the component name and category.",
        "Проверьте название и категорию компонента.",
        "Перевірте назву й категорію компонента.",
    ],
    quantity: [
        "Check the quantity and price.",
        "Проверьте количество и цену.",
        "Перевірте кількість і ціну.",
    ],
    currency: [
        "Check the currency and exchange rate.",
        "Проверьте валюту и курс.",
        "Перевірте валюту й курс.",
    ],
    project: ["Choose a project.", "Выберите проект.", "Виберіть проєкт."],
    line: [
        "Check the components in this record.",
        "Проверьте компоненты в записи.",
        "Перевірте компоненти в записі.",
    ],
    status: [
        "Check status names, colors and receipt rules.",
        "Проверьте названия, цвета статусов и правила поступления.",
        "Перевірте назви, кольори статусів і правила надходження.",
    ],
    reserved: [
        "Received is a reserved status.",
        "Статус «Получено» зарезервирован.",
        "Статус «Отримано» зарезервовано.",
    ],
    default: [
        "Select a default from the current list.",
        "Выберите значение по умолчанию из текущего списка.",
        "Виберіть типове значення з поточного списку.",
    ],
    names: [
        "Use unique names up to 120 characters.",
        "Названия должны быть уникальными и не длиннее 120 символов.",
        "Назви мають бути унікальними й не довшими за 120 символів.",
    ],
    number: ["Enter a valid number.", "Введите корректное число.", "Введіть коректне число."],
    bounds: [
        "Check the minimum and maximum values.",
        "Проверьте минимальное и максимальное значения.",
        "Перевірте мінімальне й максимальне значення.",
    ],
    dimensions: ["Check the dimensions.", "Проверьте габариты.", "Перевірте габарити."],
    both: ["Enter both values.", "Введите оба значения.", "Введіть обидва значення."],
    order: [
        "Check the order of the range limits.",
        "Проверьте порядок границ диапазона.",
        "Перевірте порядок меж діапазону.",
    ],
    value: ["Enter a value.", "Введите значение.", "Введіть значення."],
    units: [
        "Check the unit of measurement.",
        "Проверьте единицу измерения.",
        "Перевірте одиницю вимірювання.",
    ],
    sign: [
        "Check the signs before and after the number.",
        "Проверьте знаки до и после числа.",
        "Перевірте знаки до й після числа.",
    ],
    choices: [
        "Check the selected options.",
        "Проверьте выбранные варианты.",
        "Перевірте вибрані варіанти.",
    ],
    bool: ["Use true or false.", "Укажите true или false.", "Укажіть true або false."],
    rules: [
        "Check the category fields and inheritance rules.",
        "Проверьте характеристики категории и правила наследования.",
        "Перевірте характеристики категорії та правила успадкування.",
    ],
    conflict: [
        "These rules conflict with a saved component.",
        "Новые правила несовместимы с сохранённым компонентом.",
        "Нові правила несумісні зі збереженим компонентом.",
    ],
    clearSigns: [
        "Clear saved number signs before removing this field.",
        "Перед удалением поля уберите знаки у чисел.",
        "Перед видаленням поля приберіть знаки біля чисел.",
    ],
    slug: [
        "Enter a unique slug with Latin letters, digits, hyphens or underscores.",
        "Введите уникальный слаг из латинских букв, цифр, дефисов или подчёркиваний.",
        "Введіть унікальний слаг із латинських літер, цифр, дефісів або підкреслень.",
    ],
    duplicate: [
        "Check for duplicate names and verify the slug.",
        "Проверьте слаг, совпадения названий.",
        "Перевірте слаг, збіги назв.",
    ],
    rename: [
        "Save the category before renaming a field.",
        "Сохраните категорию перед переименованием поля.",
        "Збережіть категорію перед перейменуванням поля.",
    ],
    csvSize: [
        "Choose a CSV up to 8 MiB with 1 to 5000 records.",
        "Выберите CSV до 8 МиБ с количеством записей от 1 до 5000.",
        "Виберіть CSV до 8 МіБ із кількістю записів від 1 до 5000.",
    ],
    csvFormat: [
        "Check the CSV encoding, quotes and column count.",
        "Проверьте кодировку CSV, кавычки и количество столбцов.",
        "Перевірте кодування CSV, лапки й кількість стовпців.",
    ],
    csvHeader: [
        "Check the CSV column names and required headers.",
        "Проверьте названия и наличие обязательных столбцов CSV.",
        "Перевірте назви й наявність обов’язкових стовпців CSV.",
    ],
    csvName: [
        "Use a filename ending in .csv.",
        "Укажите имя файла с расширением .csv.",
        "Укажіть ім’я файлу з розширенням .csv.",
    ],
    renameConflict: [
        "Choose an unused value. Check existing records and settings.",
        "Значение уже занято. Проверьте записи и настройки.",
        "Значення вже зайнято. Перевірте записи та налаштування.",
    ],
    csvCard: [
        "Exactly one CSV row must match the selected slug.",
        "В CSV должна быть ровно одна строка с выбранным слагом.",
        "У CSV має бути рівно один рядок з вибраним слагом.",
    ],
    csvCategory: [
        "Edit the category and its fields in the editor first.",
        "Сначала измените категорию и её поля в редакторе.",
        "Спочатку змініть категорію та її поля в редакторі.",
    ],
    csvParent: [
        "Place parent categories before their children.",
        "Поместите родительские категории перед дочерними.",
        "Розмістіть батьківські категорії перед дочірніми.",
    ],
    csvId: [
        "Check category and component identifiers.",
        "Проверьте идентификаторы категорий и компонентов.",
        "Перевірте ідентифікатори категорій і компонентів.",
    ],
    preview: [
        "The preview expired. Review the changes again.",
        "Срок предпросмотра истёк. Проверьте изменения заново.",
        "Термін попереднього перегляду минув. Перевірте зміни знову.",
    ],
    nothing: ["Nothing to export.", "Нет данных для экспорта.", "Немає даних для експорту."],
    unknown: [
        "Could not complete the operation. Check the data and folder access.",
        "Не удалось выполнить операцию. Проверьте данные и доступ к папке.",
        "Не вдалося виконати операцію. Перевірте дані й доступ до папки.",
    ],
};

export function errorMessage(raw: string, t: Translate) {
    const row = /^CSV (\d+): /.exec(raw);
    const [code, ...fields] = raw.slice(row?.[0].length ?? 0).split("|");
    const label = Object.hasOwn(labels, code) ? labels[code] : labels.unknown;
    return (
        (row ? t("CSV row ", "Строка CSV ", "Рядок CSV ") + row[1] + " · " : "") +
        (fields.length && Object.hasOwn(labels, code) ? fields.join("|") + " · " : "") +
        t(...label)
    );
}
