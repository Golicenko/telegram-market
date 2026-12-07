"""Audited menu inventory and implemented offline/owner-bound CPM1 adapters.

Source: cpm1_bot.py, SHA256 8830c3f5e52051d5ecd5127253b7f58ac71a6d940a9be96d6ae9f16b012bdac1.
Catalogue membership or administrator status cannot execute an absent adapter.
Prices deliberately do not live here: the game-services financial policy owns them.
"""

from .game_cpm1_provider import PROFILE_CODES, CONTROL_CODES

SOURCE_SHA256 = "8830c3f5e52051d5ecd5127253b7f58ac71a6d940a9be96d6ae9f16b012bdac1"

CATEGORIES = (
    {"code": "account", "title": "Управление аккаунтом", "icon": "account",
     "description": "Сетевое подключение и изменения игрового аккаунта пока не перенесены и не проверены."},
    {"code": "economy", "title": "Экономика", "icon": "coin",
     "description": "Изменения игровых денег, коинов и рейтинга пока недоступны."},
    {"code": "cars", "title": "Автомобили", "icon": "car",
     "description": "Сетевой адаптер операций с игровыми автомобилями ещё не подключён и не проверен."},
    {"code": "unlocks", "title": "Разблокировки", "icon": "unlock",
     "description": "Сетевые операции разблокировок ещё не перенесены и не проверены."},
    {"code": "generator", "title": "Генератор", "icon": "bolt",
     "description": "Создание и заполнение настоящих игровых аккаунтов пока не подключено."},
    {"code": "garage", "title": "Инспектор гаража", "icon": "search",
     "description": "Локальный анализ предоставленных JSON-файлов без входа в игру и без изменений аккаунта."},
    {"code": "history", "title": "История операций", "icon": "history",
     "description": "Сохранённые результаты, этапы выполнения и финансовый статус ваших операций."},
)

_DESCRIPTIONS = {'account': 'Подключение CPM1 и управление своим игровым аккаунтом. Пароль входа не сохраняется.',
    'economy': 'Операции с игровыми деньгами, коинами и рейтингом подключённого аккаунта CPM1.',
    'unlocks': 'Разблокировки профиля CPM1 с повторным чтением результата с сервера.',
    'garage': 'Гараж подключённого аккаунта CPM1 и отдельные локальные инструменты JSON.'}
CATEGORIES = tuple({**category, 'description': _DESCRIPTIONS.get(category['code'], category['description'])} for category in CATEGORIES)

PROVIDER_UNAVAILABLE = (
    "Сетевой адаптер ещё не подключён и не проверен. "
    "Операция пока недоступна, в том числе для администратора; средства не резервируются."
)
PRIVATE_CONNECTION_UNAVAILABLE = (
    "Сетевой адаптер подключения игрового аккаунта ещё не подключён и не проверен. "
    "Пароли и игровые токены не запрашиваются и не сохраняются."
)


def _service(code, title, category, description, functions, lines, *, adapter=None, reason=PROVIDER_UNAVAILABLE):
    return {"code": code, "title": title, "category": category, "description": description,
            "adapter": adapter, "unavailable_reason": None if adapter else reason,
            "source_functions": list(functions), "source_lines": lines}


_ACCOUNT = (
    ("account_login", "Подключить игровой аккаунт", "В исходнике: email и пароль для входа в CPM1.", ("get_email", "get_password"), "8191–8202, 10165–10199"),
    ("account_register_random", "Случайный игровой аккаунт", "В исходнике: настоящая регистрация с автоматически созданными данными.", ("register_cpm1_account",), "9144–9183, 6137–6168"),
    ("account_register_custom", "Создать аккаунт со своими данными", "В исходнике: email → пароль → регистрация у игрового провайдера.", ("register_cpm1_account",), "8178–8190, 10337–10398"),
    ("account_change_email", "Изменить email", "Смена email подключённого игрового аккаунта.", ("CPMNuker.change_email",), "963–981, 10401–10432"),
    ("account_change_password", "Изменить пароль", "Смена пароля подключённого игрового аккаунта.", ("CPMNuker.change_password",), "983–1001, 10434–10465"),
    ("account_change_id", "Изменить игровой ID", "Изменение ID подключённого игрового аккаунта.", ("CPMNuker.change_player_id",), "949–961, 10520–10530"),
    ("account_clone", "Клонировать аккаунт", "В исходнике: данные источника и получателя, затем перенос профиля и машин.", ("cpm1_clone_account",), "1911–1951, 10566–10591"),
    ("account_bulk_clone", "Массовое клонирование", "В исходнике: аккаунт-источник → количество → отдельное подтверждение.", ("web_bulk_clone", "_bulkclone_run_operation"), "3200–3262, 3547–3616, 10295–10335"),
    ("account_fix", "Исправить игровой профиль", "В исходнике: Fix изменяет игровые данные. Это не локальная диагностика.", ("CPMNuker.fix_account",), "1185–1218, 9574"),
    ("account_refresh", "Обновить данные аккаунта", "Получение актуального профиля через игровое подключение из исходника.", ("refresh_account_data",), "5615–5627, 9478–9487"),
    ("account_saved_list", "Мои игровые аккаунты", "В исходнике: список сохранённых игровых учётных записей.", ("show_cpm1_my_accounts",), "7698–7741"),
    ("account_saved_switch", "Переключить игровой аккаунт", "В исходнике: повторный вход в выбранную сохранённую учётную запись.", ("_auto_login_cpm1",), "7599–7639, 9197–9250"),
    ("account_saved_delete", "Убрать аккаунт из списка", "В исходнике удаляется сохранённая запись, а не аккаунт у игрового провайдера.", ("remove_user_cpm1_account",), "4502–4520, 7743–7760, 9191–9196"),
    ("account_saved_export", "Экспорт списка аккаунтов", "Экспорт паролей из исходника намеренно не переносится.", ("_send_accounts_export_txt",), "7763–7799"),
    ("account_logout", "Отключить игровой аккаунт", "В исходнике: подтверждение завершения игровой сессии.", ("render_screen", "_handle_callback_inner"), "8321–8327, 9464–9474"),
)

SERVICES = tuple(_service(code, title, "account", description, functions, lines,
                          reason=PRIVATE_CONNECTION_UNAVAILABLE if code in {
                              "account_login", "account_saved_list", "account_saved_switch",
                              "account_saved_delete", "account_saved_export", "account_logout",
                          } else PROVIDER_UNAVAILABLE)
                 for code, title, description, functions, lines in _ACCOUNT)

SERVICES += (
    _service("economy_money", "Игровые деньги", "economy", "В исходнике: сумма игровых денег до 50 000 000.", ("CPMNuker.set_money",), "940–941, 10532–10547"),
    _service("economy_coins", "Игровые коины", "economy", "В исходнике: количество игровых коинов до 500 000.", ("CPMNuker.set_coin",), "942–943, 10549–10564"),
    _service("economy_rank", "King Rank", "economy", "Изменение игрового рейтинга у провайдера.", ("CPMNuker.set_rank",), "1087–1134, 9573"),
    _service("cars_manual", "Открыть машину по Car ID", "cars", "В исходнике: ввод идентификатора модели и изменение игрового гаража.", ("cpm1_inject_car",), "1969–2021, 8311–8315, 10617–10690"),
    _service("cars_auto", "Автоматически открыть машины", "cars", "В исходнике: отдельное подтверждение массового изменения игрового гаража.", ("cpm1_inject_cars_auto",), "2023–2095, 9773–9873"),
)

_FIXED_CARS = (
    (266, "Maserati MC20"), (263, "Mercedes-Benz 170 V (W136)"), (268, "Fiat 500 Abarth"),
    (267, "Alfa Romeo Giulia"), (265, "BMW 8 Series E31"), (276, "Buggy RZR Pro R"),
    (274, "Buggy Maverick X3"), (275, "UAZ Hunter"), (258, "W124"), (264, "Camry"),
)
SERVICES += tuple(_service(f"cars_model_{car_id}", title, "cars", "Быстрый выбор модели из исходного меню; запись в игровой гараж отключена.",
                           ("create_unlock_cars_keyboard", "_handle_callback_inner"), "6846–6886, 9697–9772")
                  for car_id, title in _FIXED_CARS)

_UNLOCKS = (
    ("w16", "W16", "unlock_w16", "1003–1004, 9567"),
    ("horns", "Сигналы", "unlock_horns", "1006–1007, 9568"),
    ("fuel", "Бесконечное топливо", "unlimited_fuel", "1012–1013, 9569"),
    ("damage", "Без повреждений", "disable_damage", "1009–1010, 9570"),
    ("smoke", "Дым", "unlock_smoke", "1015–1016, 8920–8931"),
    ("police", "Мигалки и СГУ", "unlock_police", "1018–1055, 8920–8931"),
    ("animations", "Анимации", "unlock_animations", "1057–1065, 9575"),
    ("wheels", "Колёса", "unlock_wheels", "1067–1078, 9576"),
    ("houses", "Дома", "unlock_houses", "1080–1081, 9577"),
    ("levels", "Уровни", "complete_all_levels", "1083–1085, 9578"),
    ("male_clothes", "Мужская одежда", "unlock_equipments_male", "1157–1169, 9579"),
    ("female_clothes", "Женская одежда", "unlock_equipments_female", "1171–1183, 9580"),
    ("all", "Все разблокировки", "unlock_all_features", "1220–1236, 9581"),
)
SERVICES += tuple(_service(f"unlock_{code}", title, "unlocks", "Операция из исходного раздела разблокировок; игровые данные не изменяются.",
                           (f"CPMNuker.{function}",), lines,
                           reason="Недоступно уже в исходном боте. " + PROVIDER_UNAVAILABLE if code in {"smoke", "police"} else PROVIDER_UNAVAILABLE)
                  for code, title, function, lines in _UNLOCKS)

SERVICES += (
    _service("generator_full", "Генератор полных аккаунтов CPM1", "generator",
             "Исходный сценарий: 1/3/5/10 или своё количество, рекламный ID и шаблон. Он создаёт настоящие аккаунты и пишет игровые данные; случайные строки не выдаются за результат.",
             ("show_cpm1_full_generator_menu", "_worker_generate_full_accounts", "show_cpm1_template_menu"), "7083–7455, 9390–9459"),
    _service("garage_cloud_inspect", "Прочитать гараж из игры", "garage", "Исходный сетевой инспектор требует входа в игровой аккаунт. Сейчас не подключён.",
             ("cpm1_format_garage_report", "_got_inspect_password"), "1544–1614, 7847–7909, 9258–9368", reason=PRIVATE_CONNECTION_UNAVAILABLE),
    _service("garage_cloud_export", "Получить JSON гаража из игры", "garage", "Исходный сетевой экспорт пока не перенесён в проверенный адаптер.",
             ("cpm1_export_garage_json", "cpm1_send_garage_json"), "1455–1511", reason=PRIVATE_CONNECTION_UNAVAILABLE),
    _service("garage_inspect", "Анализ JSON гаража", "garage", "Анализ вашего JSON-файла: количество, Car ID, модель и наличие винилов. Без входа в игру и без изменений аккаунта.",
             ("cpm1_format_garage_report", "format_cars_blockquote"), "1513–1614", adapter="garage_inspect"),
    _service("garage_compare", "Сравнение двух JSON гаража", "garage", "Сравнение предоставленных списков по ID, модели и признаку винилов, включая повторения. Не проверяет игровой аккаунт.",
             ("compare_car_data",), "4190–4219", adapter="garage_compare"),
)

APPROVED_LOCAL_CODES = frozenset({"garage_inspect", "garage_compare"})

_NETWORK_DESCRIPTIONS = {
    'account_login': 'Вход в собственный аккаунт CPM1 для выполнения услуг. Подключение не списывает AF; пароль не сохраняется.',
    'account_saved_list': 'Ваши активные зашифрованные подключения CPM1 и срок их действия.',
    'account_saved_switch': 'Выбор подключённого аккаунта для следующей операции.',
    'account_saved_delete': 'Удалить только подключение из AutoFlow, не игровой аккаунт.',
    'account_logout': 'Закрыть подключение CPM1 и удалить сохранённый токен из AutoFlow.',
    'account_refresh': 'Получить актуальные данные своего профиля с сервера CPM1.',
    'garage_cloud_inspect': 'Прочитать гараж своего подключённого аккаунта CPM1.',
    'garage_cloud_export': 'Получить JSON своего гаража с сервера CPM1. Приватный файл доступен владельцу 30 минут.',
}
SERVICES = tuple({**service, 'adapter': service['code'], 'unavailable_reason': None,
    'description': _NETWORK_DESCRIPTIONS.get(service['code'], service['description'].replace('В исходнике: ', '').replace('Операция из исходного раздела разблокировок; игровые данные не изменяются.', 'Изменение своего профиля CPM1; результат проверяется повторным чтением сервера.'))}
    if service['code'] in PROFILE_CODES | CONTROL_CODES else service for service in SERVICES)


def is_local_service(code):
    return isinstance(code, str) and code in APPROVED_LOCAL_CODES
