import React, { useEffect, useRef, useState } from 'react'
import { Icon, SourceChip } from './ui.jsx'
import { blankItem, notepadText, readDropPayload } from '../lib/notepad.js'
import { copyText } from '../lib/util.js'

/** 高度随内容伸缩的 textarea */
function AutoTextarea({ value, onChange, placeholder }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(260, Math.max(46, el.scrollHeight)) + 'px'
  }, [value])
  return (
    <textarea
      ref={ref}
      className="np-body-input"
      value={value}
      rows={2}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      spellCheck={false}
    />
  )
}

export function Notepad({
  open,
  items = [],
  dragActive,
  saveState,
  paperTitle,
  onOpen,
  onClose,
  onChange,
  onSave,
  onOpenSource,
}) {
  const [over, setOver] = useState(false)
  const [copied, setCopied] = useState(false)
  const dropDepth = useRef(0)

  const update = (id, patch) => onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it)))
  const remove = (id) => onChange(items.filter((it) => it.id !== id))
  const move = (id, dir) => {
    const i = items.findIndex((it) => it.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= items.length) return
    const next = items.slice()
    const [it] = next.splice(i, 1)
    next.splice(j, 0, it)
    onChange(next)
  }

  const addBlank = () => {
    const it = blankItem()
    onChange([...items, it])
    setTimeout(() => document.getElementById(`np-title-${it.id}`)?.focus(), 30)
  }

  const copyAll = async () => {
    if (!items.length) return
    if (await copyText(notepadText(items))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    }
  }

  const clearAll = () => {
    if (!items.length) return
    if (window.confirm('清空编辑台里的全部内容？清空后无法恢复。')) onChange([])
  }

  const handleDrop = (e) => {
    e.preventDefault()
    dropDepth.current = 0
    setOver(false)
    const item = readDropPayload(e)
    if (!item) return
    const exists = items.find((it) => {
      const page = it.source?.page ?? ''
      return page === (item.source?.page ?? '') && it.body.replace(/\s+/g, '').slice(0, 60) === item.body.replace(/\s+/g, '').slice(0, 60)
    })
    if (exists) {
      document.getElementById(`np-item-${exists.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      const el = document.getElementById(`np-item-${exists.id}`)
      if (el) {
        el.classList.add('np-flash')
        setTimeout(() => el.classList.remove('np-flash'), 1200)
      }
      return
    }
    onChange([...items, item])
    setTimeout(() => {
      document.getElementById(`np-item-${item.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 120)
  }

  // 拖拽结束（包括按 Esc 取消）时清掉高亮，避免残留"松手放入"遮罩
  useEffect(() => {
    if (!dragActive) {
      setOver(false)
      dropDepth.current = 0
    }
  }, [dragActive])

  // Ctrl / Cmd + S：立即保存
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        onSave?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onSave])

  if (!open) {
    if (dragActive) {
      return (
        <div
          className={`np-dock ${over ? 'over' : ''}`}
          onDragEnter={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            handleDrop(e)
            onOpen?.()
          }}
        >
          <span className="np-dock-icon">
            <Icon.plus size={16} />
          </span>
          <span>放到编辑台</span>
        </div>
      )
    }
    return (
      <button className="np-tab" onClick={onOpen} title="编辑台：把步骤拖进来改写、保存">
        <Icon.pen size={13} />
        <span>编辑台</span>
        {items.length > 0 && <b>{items.length}</b>}
      </button>
    )
  }

  return (
    <aside className="notepad" aria-label="编辑台">
      <div className="np-head">
        <div className="np-head-top">
          <div className="np-title">
            <span className="np-mark">
              <Icon.pen size={14} />
            </span>
            编辑台
            <span className="np-count">{items.length}</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="收起编辑台">
            <Icon.close size={15} />
          </button>
        </div>
        <div className="np-sub">把页面里的步骤、译文或表格行拖进来，也可以自己新建一条。内容只保存在本机。</div>
        {paperTitle && <div className="np-paper">{paperTitle}</div>}
      </div>

      <div className="np-tools">
        <button className="btn btn-sm btn-primary" onClick={addBlank}>
          <Icon.plus size={12} />
          新建
        </button>
        <button className="btn btn-sm" onClick={copyAll} disabled={!items.length}>
          <Icon.copy size={12} />
          {copied ? '已复制' : '复制全部'}
        </button>
        <button className="btn btn-sm btn-ghost" onClick={clearAll} disabled={!items.length}>
          清空
        </button>
      </div>

      <div
        className={`np-body ${over ? 'over' : ''} ${items.length ? '' : 'is-empty'}`}
        onDragEnter={(e) => {
          e.preventDefault()
          dropDepth.current += 1
          setOver(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={() => {
          dropDepth.current = Math.max(0, dropDepth.current - 1)
          if (!dropDepth.current) setOver(false)
        }}
        onDrop={handleDrop}
      >
        {items.length === 0 ? (
          <div className="np-empty">
            <span className="np-empty-icon">
              <Icon.panel size={22} />
            </span>
            <b>把内容拖到这里</b>
            <span>步骤、译文、表格行都行；拖进来后可以随意改写小标题和正文。</span>
            <em>也可以点上面的「新建」自己写一条</em>
          </div>
        ) : (
          items.map((it, i) => (
            <div className="np-item" key={it.id} id={`np-item-${it.id}`}>
              <div className="np-item-head">
                <span className="np-n">{String(i + 1).padStart(2, '0')}</span>
                <input
                  id={`np-title-${it.id}`}
                  className="np-title-input"
                  value={it.title}
                  placeholder="小标题，如 溶解、离心"
                  onChange={(e) => update(it.id, { title: e.target.value })}
                />
                <div className="np-item-tools">
                  <button title="上移" disabled={i === 0} onClick={() => move(it.id, -1)}>
                    <Icon.arrowUp size={12} />
                  </button>
                  <button title="下移" disabled={i === items.length - 1} onClick={() => move(it.id, 1)}>
                    <Icon.arrowDown size={12} />
                  </button>
                  <button title="删除这一条" onClick={() => remove(it.id)}>
                    <Icon.trash size={12} />
                  </button>
                </div>
              </div>
              <AutoTextarea
                value={it.body}
                placeholder="写下这一步的具体操作…"
                onChange={(v) => update(it.id, { body: v })}
              />
              {(it.params || []).length > 0 && (
                <div className="np-params">
                  {it.params.map((p, k) => (
                    <span className="param" key={k}>
                      <span className="pk">{p.k}</span>
                      <span className="pv">{p.v}</span>
                    </span>
                  ))}
                </div>
              )}
              <div className="np-item-foot">
                {it.source?.page ? <SourceChip quote={it.source} onClick={onOpenSource} /> : <span className="tiny muted">手写条目</span>}
                {it.meta && <span className="np-meta">{it.meta}</span>}
                {it.en && (
                  <details className="np-en">
                    <summary>原文</summary>
                    <p>{it.en}</p>
                  </details>
                )}
              </div>
            </div>
          ))
        )}
        {over && <div className="np-drop-hint">松手放入编辑台</div>}
      </div>

      <div className="np-foot">
        <span className={`np-save ${saveState || ''}`}>
          {saveState === 'saving'
            ? '保存中…'
            : saveState === 'saved'
              ? '已保存到本机'
              : saveState === 'dirty'
                ? '待保存…'
                : '修改会自动保存'}
        </span>
        <button className="btn btn-sm" onClick={onSave} disabled={!items.length && !saveState}>
          <Icon.check size={12} />
          保存
        </button>
      </div>
    </aside>
  )
}
