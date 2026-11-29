
import React, { useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { Trip, Expense } from '../types';
import { analyzeExpenses } from '../geminiService';

interface ExpenseViewProps {
  trip: Trip;
  onAddExpense: (expense: Omit<Expense, 'id'>) => void;
}

const COLORS = ['#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#8b5cf6'];

const ExpenseView: React.FC<ExpenseViewProps> = ({ trip, onAddExpense }) => {
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [newExpense, setNewExpense] = useState({ title: '', amount: '', category: 'Food', date: new Date().toISOString().split('T')[0], payerId: 'Me' });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpense.title || !newExpense.amount) return;
    
    onAddExpense({
      title: newExpense.title,
      amount: parseFloat(newExpense.amount),
      currency: 'USD',
      category: newExpense.category,
      date: newExpense.date,
      payerId: newExpense.payerId
    });
    
    setIsAdding(false);
    setNewExpense({ title: '', amount: '', category: 'Food', date: new Date().toISOString().split('T')[0], payerId: 'Me' });
  };

  const data = trip.expenses.reduce((acc: any[], expense) => {
    const existing = acc.find(a => a.name === expense.category);
    if (existing) {
      existing.value += expense.amount;
    } else {
      acc.push({ name: expense.category, value: expense.amount });
    }
    return acc;
  }, []);

  const total = trip.expenses.reduce((sum, e) => sum + e.amount, 0);

  const handleRunAnalysis = async () => {
    if (trip.expenses.length === 0) return;
    setIsAnalyzing(true);
    try {
      const result = await analyzeExpenses(trip.expenses, trip.budget);
      setAnalysis(result);
    } catch (error) {
      console.error("Analysis failed", error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-10 animate-in fade-in duration-500">
      {/* AI Budget Insights Section */}
      <div className="bg-slate-900 text-white p-8 rounded-[2.5rem] shadow-2xl relative overflow-hidden group">
        <div className="absolute top-0 right-0 p-8 opacity-10 text-8xl group-hover:scale-110 transition-transform duration-700">💎</div>
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="max-w-xl">
            <h3 className="text-2xl font-black mb-2 flex items-center gap-2">
              <span className="text-amber-400">⚡</span> Gemini Budget Analyst
            </h3>
            <p className="text-slate-400 text-sm font-medium mb-6">
              Our AI examines your spending patterns to find travel hacks and hidden savings for your {trip.budget} trip.
            </p>
            {analysis ? (
              <div className="bg-white/5 backdrop-blur-md p-6 rounded-2xl border border-white/10 text-slate-200 text-sm leading-relaxed whitespace-pre-wrap italic">
                {analysis}
                <button 
                  onClick={() => setAnalysis(null)}
                  className="mt-4 block text-amber-400 font-bold uppercase tracking-widest text-[10px] hover:underline"
                >
                  Refresh Analysis
                </button>
              </div>
            ) : (
              <button 
                onClick={handleRunAnalysis}
                disabled={isAnalyzing || trip.expenses.length === 0}
                className="bg-amber-500 hover:bg-amber-600 text-white px-8 py-3 rounded-2xl font-black transition-all flex items-center gap-3 disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : '✨'}
                {isAnalyzing ? 'Analyzing Patterns...' : 'Run AI Spend Audit'}
              </button>
            )}
          </div>
          <div className="text-center md:text-right">
            <p className="text-5xl font-black text-amber-400 mb-1">${total.toLocaleString()}</p>
            <p className="text-xs font-black text-slate-500 uppercase tracking-widest">Global Expenditure</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="bg-slate-50 p-8 rounded-[2.5rem] border border-slate-100">
          <h3 className="text-xl font-black text-slate-800 mb-8">Category Breakdown</h3>
          <div className="h-[300px] w-full bg-white rounded-[2rem] p-4 shadow-sm">
            {data.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data}
                    cx="50%"
                    cy="50%"
                    innerRadius={70}
                    outerRadius={95}
                    paddingAngle={8}
                    dataKey="value"
                    stroke="none"
                  >
                    {data.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend verticalAlign="bottom" height={36}/>
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-full text-slate-300 font-bold italic">No spending data yet</div>
            )}
          </div>
        </div>

        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-8">
            <h3 className="text-xl font-black text-slate-800">Recent Transactions</h3>
            <button onClick={() => setIsAdding(true)} className="bg-slate-800 text-white px-5 py-2 rounded-xl text-xs font-bold hover:bg-slate-900 transition-all">+ Add</button>
          </div>
          
          {isAdding && (
            <form onSubmit={handleAddSubmit} className="mb-6 p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-4">
              <input 
                type="text" 
                placeholder="Expense Title" 
                value={newExpense.title}
                onChange={e => setNewExpense({...newExpense, title: e.target.value})}
                className="w-full p-3 rounded-xl border border-slate-200 text-sm font-bold"
                required
              />
              <div className="flex gap-4">
                <input 
                  type="number" 
                  placeholder="Amount" 
                  value={newExpense.amount}
                  onChange={e => setNewExpense({...newExpense, amount: e.target.value})}
                  className="w-1/2 p-3 rounded-xl border border-slate-200 text-sm font-bold"
                  required
                />
                <select 
                  value={newExpense.category}
                  onChange={e => setNewExpense({...newExpense, category: e.target.value})}
                  className="w-1/2 p-3 rounded-xl border border-slate-200 text-sm font-bold bg-white"
                >
                  <option value="Food">Food</option>
                  <option value="Transport">Transport</option>
                  <option value="Accommodation">Accommodation</option>
                  <option value="Activities">Activities</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="flex gap-4">
                <button type="button" onClick={() => setIsAdding(false)} className="flex-1 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-200 transition-all">Cancel</button>
                <button type="submit" className="flex-1 py-3 rounded-xl font-bold bg-amber-500 text-white hover:bg-amber-600 transition-all">Save</button>
              </div>
            </form>
          )}
          <div className="space-y-4 max-h-[450px] overflow-y-auto pr-2 custom-scrollbar flex-1">
            {trip.expenses.length === 0 ? (
              <div className="text-center py-20 opacity-30 grayscale italic">
                <span className="text-5xl">🧾</span>
                <p className="mt-4 font-bold">Waiting for input...</p>
              </div>
            ) : (
              trip.expenses.map((expense) => (
                <div key={expense.id} className="flex items-center justify-between p-4 rounded-2xl hover:bg-slate-50 transition-all border border-transparent hover:border-slate-100">
                  <div className="flex items-center gap-5">
                    <div className="w-12 h-12 rounded-2xl bg-white shadow-sm flex items-center justify-center text-xl">
                      {expense.category === 'Food' ? '🍽️' : expense.category === 'Transport' ? '🚕' : '🏨'}
                    </div>
                    <div>
                      <p className="font-black text-slate-800">{expense.title}</p>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{expense.date} • {expense.payerId}</p>
                    </div>
                  </div>
                  <p className="font-black text-slate-800 text-lg">${expense.amount}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExpenseView;
