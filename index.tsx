
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { 
  Calendar, 
  LayoutDashboard, 
  BarChart3, 
  Package, 
  Users, 
  AlertTriangle, 
  CheckCircle2, 
  Info,
  Sun,
  Moon
} from 'lucide-react';

/**
 * ЦЕНТРАЛЬНАЯ КОНФИГУРАЦИЯ СКЛАДА
 * Все бизнес-параметры вынесены сюда для удобства изменения.
 */
const WAREHOUSE_CONFIG = {
  // Месяцы активного сезона (Апрель-Сентябрь, Декабрь)
  seasonalMonths: [4, 5, 6, 7, 8, 9, 12],
  
  // Полезное рабочее время в 12-часовой смене (минус перерывы)
  productiveHoursPerShift: 11,
  
  // Сколько часов кладовщик может помогать в сборке (по условию 1 час)
  storekeeperHelpingHours: 1,

  // Нормативы производительности
  norms: {
    boxesPerHour: 175,   // Сборка коробок на 1 человека в час
    palletsPerHour: 32   // Приемка паллет на 1 человека в час
  },

  // Штатное расписание (количество живых людей в компании по должностям)
  staffing: {
    lead: 3,           // Старшие смены
    storekeeper: 9,    // Кладовщики
    loader: 9,         // Грузчики
    picker: 15,        // Наборщики
    reachTruck: 3,     // Операторы ричтрака
    forklift: 3        // Операторы погрузчика
  },

  // Минимально допустимый состав на смену (ниже опускаться нельзя)
  minStaffRequirements: {
    day: { lead: 1, storekeeper: 2, loader: 3, reachTruck: 1, forklift: 1, picker: 5 },
    night: { lead: 1, storekeeper: 2, loader: 3, reachTruck: 1, forklift: 1, picker: 5 }
  },

  // Ограничения для сотрудников
  constraints: {
    minShiftsPerMonth: 17,    // Минимум смен для стабильного дохода
    maxShiftsPerMonth: 22,    // Максимально допустимая нагрузка (переработки)
    maxConsecutiveShifts: 2   // Параметр: макс. смен подряд (для инфо)
  }
};

const ROLE_DISPLAY_NAMES: Record<string, string> = {
  lead: "Старший смены",
  storekeeper: "Кладовщик (приемщик)",
  loader: "Грузчик",
  picker: "Наборщик",
  reachTruck: "Оп. ричтрака",
  forklift: "Оп. погрузчика"
};

/**
 * ЯДРО БИЗНЕС-ЛОГИКИ (WarehouseEngine)
 */
class WarehouseEngine {
  /** Определяет сезонность по дате */
  static isHighSeason(date: Date): boolean {
    return WAREHOUSE_CONFIG.seasonalMonths.includes(date.getMonth() + 1);
  }

  /** Определяет пиковый день (Пн, Ср, Пт в сезон) */
  static isPeakLoadDay(date: Date): boolean {
    const day = date.getDay(); // 0 - ВС, 1 - ПН
    return this.isHighSeason(date) && [1, 3, 5].includes(day);
  }

  /** Основной расчет ресурсов на одну смену */
  static calculateSingleShift(type: 'day' | 'night', totalBoxes: number, totalPallets: number) {
    const min = WAREHOUSE_CONFIG.minStaffRequirements[type];
    const { norms, productiveHoursPerShift, storekeeperHelpingHours } = WAREHOUSE_CONFIG;
    
    // 1. Считаем потребность в ПРИЕМКЕ (Кладовщики)
    // Мощность 1 кладовщика = Норматив * Рабочие часы
    const capacityPerReceiver = norms.palletsPerHour * productiveHoursPerShift;
    const neededReceivers = Math.ceil(totalPallets / capacityPerReceiver);
    const finalReceivers = Math.max(neededReceivers, min.storekeeper);
    
    // 2. Считаем ПОМОЩЬ от кладовщиков в сборке
    // По условию каждый может помогать 1 час в смену
    const extraBoxesCapacity = finalReceivers * norms.boxesPerHour * storekeeperHelpingHours;
    const remainingBoxesToPick = Math.max(0, totalBoxes - extraBoxesCapacity);
    
    // 3. Считаем потребность в НАБОРЩИКАХ
    // Мощность 1 наборщика = Норматив * Рабочие часы
    const capacityPerPicker = norms.boxesPerHour * productiveHoursPerShift;
    const neededPickers = Math.ceil(remainingBoxesToPick / capacityPerPicker);
    const finalPickers = Math.max(neededPickers, min.picker);
    
    return {
      lead: min.lead,
      storekeeper: finalReceivers,
      loader: min.loader,
      picker: finalPickers,
      reachTruck: min.reachTruck,
      forklift: min.forklift
    };
  }

  /** Расчет на полные сутки */
  static getDailyPlan(date: Date, dBoxes: number, nBoxes: number, dPallets: number) {
    const dayOfWeek = date.getDay();
    const isSunday = dayOfWeek === 0;
    const isSaturday = dayOfWeek === 6;

    const result: any = {
      date: date.toISOString().split('T')[0],
      isSeason: this.isHighSeason(date),
      day: !isSunday ? this.calculateSingleShift('day', dBoxes, dPallets) : null,
      night: !isSaturday ? this.calculateSingleShift('night', nBoxes, 0) : null,
      warnings: []
    };

    if (isSunday) result.warnings.push("Воскресенье: дневная смена и приемка отсутствуют.");
    if (isSaturday) result.warnings.push("Суббота: ночная смена отсутствует.");

    return result;
  }

  /** Генерация прогноза на месяц (симуляция) */
  static generateMonthlyProjection(year: number, month: number) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totals: Record<string, number> = Object.keys(WAREHOUSE_CONFIG.staffing).reduce((a, r) => ({ ...a, [r]: 0 }), {});

    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      const isSeason = this.isHighSeason(date);
      const isPeak = this.isPeakLoadDay(date);

      // Симулируем объемы согласно бизнес-требованиям
      let pDay = isSeason ? (isPeak ? 250 : 180) : 120;
      let bNight = isSeason ? (isPeak ? 12000 : 7500) : 4000;
      let bDay = 1500;

      const daily = this.getDailyPlan(date, bDay, bNight, pDay);
      ['day', 'night'].forEach(s => {
        if (daily[s]) {
          Object.entries(daily[s]).forEach(([role, count]) => {
            totals[role] += (count as number);
          });
        }
      });
    }

    // Сопоставление с лимитами штата
    return Object.entries(totals).map(([role, totalShifts]) => {
      const staffCount = (WAREHOUSE_CONFIG.staffing as any)[role];
      const maxShifts = staffCount * WAREHOUSE_CONFIG.constraints.maxShiftsPerMonth;
      const minShifts = staffCount * WAREHOUSE_CONFIG.constraints.minShiftsPerMonth;
      const average = totalShifts / staffCount;
      
      let status = 'OK';
      if (totalShifts > maxShifts) status = 'OVERLOAD';
      else if (totalShifts < minShifts) status = 'UNDERLOAD';

      return { role, totalShifts, staffCount, average: average.toFixed(1), status };
    });
  }
}

/**
 * ИНТЕРФЕЙС ПРИЛОЖЕНИЯ
 */
const App = () => {
  const [tab, setTab] = useState<'calc' | 'month'>('calc');
  
  // Состояния для калькулятора
  const [dateInput, setDateInput] = useState(new Date().toISOString().split('T')[0]);
  const [dayBoxes, setDayBoxes] = useState(1500);
  const [nightBoxes, setNightBoxes] = useState(7500);
  const [pallets, setPallets] = useState(120);
  const [dailyResult, setDailyResult] = useState<any>(null);

  // Состояния для отчета
  const [mYear, setMYear] = useState(2026);
  const [mMonth, setMMonth] = useState(new Date().getMonth());
  const [report, setReport] = useState<any[] | null>(null);

  const runDailyCalc = () => {
    setDailyResult(WarehouseEngine.getDailyPlan(new Date(dateInput), dayBoxes, nightBoxes, pallets));
  };

  const runMonthlyReport = () => {
    setReport(WarehouseEngine.generateMonthlyProjection(mYear, mMonth));
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Навигация */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-600 rounded-lg shadow-indigo-200 shadow-lg">
              <Package className="text-white w-6 h-6" />
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-800">
              Frost<span className="text-indigo-600">Sync</span> <span className="text-xs font-medium text-slate-400 border border-slate-200 px-1.5 py-0.5 rounded">v1.2</span>
            </h1>
          </div>
          <nav className="flex bg-slate-100 p-1 rounded-lg">
            <button 
              onClick={() => setTab('calc')}
              className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-all ${tab === 'calc' ? 'bg-white shadow text-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Калькулятор
            </button>
            <button 
              onClick={() => setTab('month')}
              className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-all ${tab === 'month' ? 'bg-white shadow text-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Прогноз 2026
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 md:p-10">
        {tab === 'calc' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Форма ввода */}
            <div className="lg:col-span-4 space-y-6">
              <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200">
                <h2 className="text-xl font-bold mb-6 text-slate-800">Ввод данных</h2>
                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 uppercase">Дата планирования</label>
                    <input type="date" value={dateInput} onChange={e => setDateInput(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 uppercase">Дневная сборка (кор.)</label>
                    <input type="number" value={dayBoxes} onChange={e => setDayBoxes(Number(e.target.value))} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 uppercase">Ночная сборка (кор.)</label>
                    <input type="number" value={nightBoxes} onChange={e => setNightBoxes(Number(e.target.value))} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 uppercase">Приемка на день (палл.)</label>
                    <input type="number" value={pallets} onChange={e => setPallets(Number(e.target.value))} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"/>
                  </div>
                  <button onClick={runDailyCalc} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-indigo-100 flex items-center justify-center gap-2 mt-4 active:scale-[0.98]">
                    Рассчитать состав
                  </button>
                </div>
              </div>
            </div>

            {/* Результаты */}
            <div className="lg:col-span-8">
              {!dailyResult ? (
                <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-slate-400 bg-white border-2 border-dashed border-slate-200 rounded-2xl p-10">
                  <LayoutDashboard size={64} className="mb-4 opacity-10" />
                  <p className="text-lg font-medium">Ожидание ввода параметров...</p>
                </div>
              ) : (
                <div className="space-y-8 animate-in fade-in duration-300 slide-in-from-bottom-4">
                  {/* Информация о периоде */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-indigo-50 border border-indigo-100 p-5 rounded-2xl">
                      <p className="text-xs font-bold text-indigo-400 uppercase mb-1">Режим склада</p>
                      <p className="text-xl font-black text-indigo-900 uppercase">
                        {dailyResult.isSeason ? 'Сезон' : 'Несезон'}
                      </p>
                    </div>
                    <div className="bg-slate-800 p-5 rounded-2xl shadow-xl">
                      <p className="text-xs font-bold text-slate-400 uppercase mb-1">Тип нагрузки</p>
                      <p className="text-xl font-black text-white uppercase">
                        {WarehouseEngine.isPeakLoadDay(new Date(dateInput)) ? 'Пиковая' : 'Стандартная'}
                      </p>
                    </div>
                  </div>

                  {dailyResult.warnings.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 p-5 rounded-2xl flex items-center gap-4 text-amber-900">
                      <AlertTriangle className="text-amber-500 shrink-0" />
                      <div className="font-semibold text-sm">
                        {dailyResult.warnings.map((w: string, i: number) => <div key={i}>{w}</div>)}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Таблица ДЕНЬ */}
                    <div className={`bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden ${!dailyResult.day && 'opacity-40 grayscale'}`}>
                      <div className="bg-amber-400 px-6 py-4 flex items-center justify-between">
                        <h3 className="text-amber-950 font-black flex items-center gap-2"><Sun size={20} /> ДЕНЬ</h3>
                        <span className="text-[10px] font-black bg-white/30 px-2 py-0.5 rounded-full uppercase">09:00 - 21:00</span>
                      </div>
                      <div className="p-2">
                        <table className="w-full text-sm">
                          <tbody className="divide-y divide-slate-50">
                            {dailyResult.day ? Object.entries(dailyResult.day).map(([role, count]) => (
                              <tr key={role} className="hover:bg-slate-50 transition-colors">
                                <td className="px-4 py-3.5 text-slate-600 font-medium">{ROLE_DISPLAY_NAMES[role]}</td>
                                <td className="px-4 py-3.5 text-right font-black text-slate-900 text-base">{count as number}</td>
                              </tr>
                            )) : <tr><td colSpan={2} className="p-10 text-center text-slate-400 font-medium italic">Смена отсутствует</td></tr>}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Таблица НОЧЬ */}
                    <div className={`bg-slate-900 rounded-3xl shadow-2xl overflow-hidden ${!dailyResult.night && 'opacity-40 grayscale'}`}>
                      <div className="bg-indigo-600 px-6 py-4 flex items-center justify-between">
                        <h3 className="text-white font-black flex items-center gap-2"><Moon size={20} /> НОЧЬ</h3>
                        <span className="text-[10px] font-black bg-indigo-400/30 text-indigo-100 px-2 py-0.5 rounded-full uppercase">21:00 - 09:00</span>
                      </div>
                      <div className="p-2">
                        <table className="w-full text-sm">
                          <tbody className="divide-y divide-slate-800">
                            {dailyResult.night ? Object.entries(dailyResult.night).map(([role, count]) => (
                              <tr key={role} className="hover:bg-slate-800 transition-colors">
                                <td className="px-4 py-3.5 text-slate-400 font-medium">{ROLE_DISPLAY_NAMES[role]}</td>
                                <td className="px-4 py-3.5 text-right font-black text-white text-base">{count as number}</td>
                              </tr>
                            )) : <tr><td colSpan={2} className="p-10 text-center text-slate-500 font-medium italic">Смена отсутствует</td></tr>}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-8 animate-in fade-in duration-500">
            {/* Настройки отчета */}
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 flex flex-wrap items-end gap-6">
              <div className="flex-1 min-w-[150px] space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase">Год планирования</label>
                <select value={mYear} onChange={e => setMYear(Number(e.target.value))} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none">
                  {[2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <div className="flex-1 min-w-[200px] space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase">Месяц</label>
                <select value={mMonth} onChange={e => setMMonth(Number(e.target.value))} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none">
                  {Array.from({length: 12}).map((_, i) => (
                    <option key={i} value={i}>{new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(new Date(2022, i))}</option>
                  ))}
                </select>
              </div>
              <button onClick={runMonthlyReport} className="px-10 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-100 flex items-center gap-2">
                <BarChart3 size={20} /> Сформировать прогноз
              </button>
            </div>

            {report && (
              <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-8 py-5 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
                  <h3 className="font-black text-slate-800 uppercase tracking-tighter">Сводка по должностям</h3>
                  <div className="flex gap-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-500"><div className="w-3 h-3 rounded bg-emerald-500"/> Норма</div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-500"><div className="w-3 h-3 rounded bg-red-500"/> Дефицит</div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="text-left bg-slate-50/30">
                        <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase">Роль</th>
                        <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase text-center">Всего смен</th>
                        <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase text-center">Ср. на чел.</th>
                        <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase text-center">Статус</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.map(r => (
                        <tr key={r.role} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-8 py-5 font-bold text-slate-700">{ROLE_DISPLAY_NAMES[r.role]}</td>
                          <td className="px-8 py-5 text-center font-black text-slate-900">{r.totalShifts}</td>
                          <td className="px-8 py-5 text-center">
                            <span className={`px-3 py-1 rounded-full font-black text-xs ${
                              r.status === 'OVERLOAD' ? 'text-red-700 bg-red-50' : 
                              r.status === 'UNDERLOAD' ? 'text-blue-700 bg-blue-50' : 'text-emerald-700 bg-emerald-50'
                            }`}>{r.average}</span>
                          </td>
                          <td className="px-8 py-5 text-center">
                            {r.status === 'OVERLOAD' ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black bg-red-100 text-red-600 uppercase tracking-tighter">
                                <AlertTriangle size={12} /> Перегрузка
                              </span>
                            ) : r.status === 'UNDERLOAD' ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black bg-blue-100 text-blue-600 uppercase tracking-tighter">
                                <Info size={12} /> Недозагруз
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-600 uppercase tracking-tighter">
                                <CheckCircle2 size={12} /> В норме
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
      
      <footer className="py-10 border-t border-slate-200 bg-white text-center">
        <p className="text-slate-400 text-sm font-medium">© 2026 FrostSync Logistics Management System</p>
        <p className="text-[10px] text-slate-300 font-bold uppercase tracking-widest mt-2">Specialized for Deep Freeze Facilities (-24°C)</p>
      </footer>
    </div>
  );
};

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
