/* ============================================================================
   components/form.js · 表单引擎
   说明书 3.7：常用字段优先、不常用字段折叠、必填标识、格式校验与就近错误提示、
              保存成功 / 失败必须明确反馈，不得点击无响应。
   设计：所有模块用同一套字段描述渲染表单，避免各页字段口径漂移。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util, UI = STJ.ui;

  /**
   * 字段类型：
   * text / textarea / number / money / date / time / datetime / select / multi /
   * checkbox / switch / rating / tags / place / file / static / hidden
   *
   * 通用属性：
   * key, label, type, required, placeholder, hint, options[], span(1|2), rows,
   * min, max, step, unit, accept, visible(values), currencyKey(money), allowCustom(select)
   */

  /* ---------------- 渲染 ---------------- */
  function fieldHtml(f, values) {
    var v = values[f.key];
    var id = 'f_' + f.key + '_' + Math.random().toString(36).slice(2, 6);
    var req = f.required ? '<span class="req">*</span>' : '';
    var label = f.label === false ? '' :
      '<label class="field-label" for="' + id + '">' + U.esc(f.label || '') + req + '</label>';
    var hint = f.hint ? '<div class="field-hint">' + U.esc(f.hint) + '</div>' : '';
    var err = '<div class="field-err" data-err="' + U.attr(f.key) + '"></div>';
    var body = '';

    switch (f.type) {
      case 'static':
        body = '<div class="sub" style="padding:2px 0">' + (f.html || U.esc(v || '')) + '</div>';
        break;

      case 'textarea':
        body = '<textarea class="textarea" id="' + id + '" data-k="' + U.attr(f.key) + '" rows="' + (f.rows || 3) +
          '" placeholder="' + U.attr(f.placeholder || '') + '">' + U.esc(v == null ? '' : v) + '</textarea>';
        break;

      case 'number':
        body = '<input class="input" type="number" inputmode="decimal" id="' + id + '" data-k="' + U.attr(f.key) +
          '" value="' + U.attr(v == null || v === '' ? '' : v) + '"' +
          (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') +
          (f.step != null ? ' step="' + f.step + '"' : '') +
          ' placeholder="' + U.attr(f.placeholder || '') + '">';
        break;

      case 'money': {
        var cur = values[f.currencyKey || 'currency'] || 'CNY';
        var major = v == null ? '' : (Number(v) / Math.pow(10, U.curInfo(cur).exp));
        if (major === 0) major = '';
        var opts = U.CURRENCIES.map(function (c) {
          return '<option value="' + c.code + '"' + (c.code === cur ? ' selected' : '') + '>' + c.code + '</option>';
        }).join('');
        body = '<div class="money-in"><input class="input" type="number" inputmode="decimal" step="any" id="' + id +
          '" data-k="' + U.attr(f.key) + '" value="' + U.attr(major) + '" placeholder="' + U.attr(f.placeholder || '0.00') + '">' +
          '<select class="select" data-cur-for="' + U.attr(f.currencyKey || 'currency') + '">' + opts + '</select></div>';
        break;
      }

      case 'select': {
        var list = (f.options || []).slice();
        if (f.allowCustom && v && list.indexOf(v) < 0) list.push(v);
        body = '<select class="select" id="' + id + '" data-k="' + U.attr(f.key) + '">' +
          (f.placeholder !== false ? '<option value="">' + U.esc(f.placeholderText || '请选择') + '</option>' : '') +
          list.map(function (o) {
            var val = typeof o === 'object' ? o.value : o;
            var txt = typeof o === 'object' ? o.label : o;
            return '<option value="' + U.attr(val) + '"' + (String(val) === String(v == null ? '' : v) ? ' selected' : '') + '>' +
              U.esc(txt) + '</option>';
          }).join('') + '</select>';
        if (f.allowCustom) {
          body += '<input class="input mt8" data-k-custom="' + U.attr(f.key) + '" placeholder="或直接输入自定义值" value="' +
            U.attr(v && (f.options || []).indexOf(v) < 0 ? v : '') + '">';
        }
        break;
      }

      case 'multi': {
        var arr = Array.isArray(v) ? v : [];
        body = '<div class="row wrap" data-multi="' + U.attr(f.key) + '">' +
          (f.options || []).map(function (o) {
            var val = typeof o === 'object' ? o.value : o;
            var txt = typeof o === 'object' ? o.label : o;
            var on = arr.indexOf(val) >= 0;
            return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-mv="' + U.attr(val) + '">' +
              U.esc(txt) + '</button>';
          }).join('') + '</div>';
        break;
      }

      case 'checkbox': {
        body = '<label class="checkrow' + (v ? ' on' : '') + '" data-check="' + U.attr(f.key) + '">' +
          '<span class="checkbox' + (v ? ' on' : '') + '">' + STJ.icon('check', 14) + '</span>' +
          '<span class="ck-label">' + U.esc(f.checkLabel || f.label || '') + '</span></label>';
        break;
      }

      case 'switch': {
        body = '<div class="row"><button type="button" class="switch' + (v ? ' on' : '') +
          '" data-switch="' + U.attr(f.key) + '" aria-pressed="' + (v ? 'true' : 'false') + '"></button>' +
          '<span class="small muted">' + U.esc(v ? (f.onText || '已开启') : (f.offText || '已关闭')) + '</span></div>';
        break;
      }

      case 'rating': {
        var r = Number(v) || 0;
        body = '<div class="row" data-rating="' + U.attr(f.key) + '" style="gap:3px">';
        for (var i = 1; i <= 5; i++) {
          body += '<button type="button" class="btn xs ghost" data-rv="' + i + '" style="color:' +
            (i <= r ? 'var(--gold)' : 'var(--text-dim)') + ';padding:0 4px">' + STJ.icon('star', 20) + '</button>';
        }
        body += '<span class="small muted" style="margin-left:6px">' + (r ? r + ' / 5' : '未评分') + '</span></div>';
        break;
      }

      case 'tags':
        body = '<input class="input" id="' + id + '" data-k="' + U.attr(f.key) + '" value="' +
          U.attr(Array.isArray(v) ? v.join('，') : (v || '')) + '" placeholder="' +
          U.attr(f.placeholder || '用逗号分隔，例如：红叶，夜枫') + '">';
        break;

      case 'place': {
        var places = STJ.repo ? STJ.repo.all('places') : [];
        body = '<select class="select" id="' + id + '" data-k="' + U.attr(f.key) + '">' +
          '<option value="">不关联地点（可手填）</option>' +
          places.map(function (p) {
            return '<option value="' + U.attr(p.id) + '"' + (p.id === v ? ' selected' : '') + '>' +
              U.esc(p.name + (p.city ? ' · ' + p.city : '')) + '</option>';
          }).join('') + '</select>';
        break;
      }

      case 'file':
        body = '<input class="input" type="file" id="' + id + '" data-file="' + U.attr(f.key) + '"' +
          (f.accept ? ' accept="' + U.attr(f.accept) + '"' : '') + (f.multiple ? ' multiple' : '') +
          ' style="padding:8px 10px">';
        break;

      case 'datetime':
        body = '<input class="input" type="datetime-local" id="' + id + '" data-k="' + U.attr(f.key) +
          '" value="' + U.attr(v || '') + '">';
        break;

      case 'hidden':
        return '<input type="hidden" data-k="' + U.attr(f.key) + '" value="' + U.attr(v == null ? '' : v) + '">';

      default:
        body = '<input class="input" type="' + (f.type === 'date' ? 'date' : f.type === 'time' ? 'time' : 'text') +
          '" id="' + id + '" data-k="' + U.attr(f.key) + '" value="' + U.attr(v == null ? '' : v) + '"' +
          (f.inputmode ? ' inputmode="' + f.inputmode + '"' : '') +
          (f.maxlength ? ' maxlength="' + f.maxlength + '"' : '') +
          ' placeholder="' + U.attr(f.placeholder || '') + '">';
    }

    var isCheck = f.type === 'checkbox';
    return '<div class="field" data-field="' + U.attr(f.key) + '"' +
      (f.span === 2 ? ' style="grid-column:1/-1"' : '') + '>' +
      (isCheck ? '' : label) + body + hint + err + '</div>';
  }

  function render(fields, values) {
    values = values || {};
    var out = '';
    var open2 = false;
    fields.forEach(function (f) {
      if (f.visible && !f.visible(values)) return;
      if (f.type === 'static' && f.divider) { out += '</div><div class="mt12">'; return; }
      out += fieldHtml(f, values);
    });
    return '<div class="form-grid" style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">' + out + '</div>';
  }

  /* ---------------- 绑定交互 ---------------- */
  function bind(root, fields, state) {
    state = state || {};

    root.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-mv]');
      if (chip) {
        var wrap = chip.closest('[data-multi]');
        var key = wrap.getAttribute('data-multi');
        var val = chip.getAttribute('data-mv');
        var arr = Array.isArray(state[key]) ? state[key] : [];
        var i = arr.indexOf(val);
        if (i >= 0) { arr.splice(i, 1); chip.classList.remove('on'); }
        else { arr.push(val); chip.classList.add('on'); }
        state[key] = arr;
        return;
      }

      var ck = e.target.closest('[data-check]');
      if (ck) {
        var k2 = ck.getAttribute('data-check');
        state[k2] = !state[k2];
        ck.classList.toggle('on', !!state[k2]);
        var box = ck.querySelector('.checkbox');
        if (box) box.classList.toggle('on', !!state[k2]);
        return;
      }

      var sw = e.target.closest('[data-switch]');
      if (sw) {
        var k3 = sw.getAttribute('data-switch');
        state[k3] = !state[k3];
        sw.classList.toggle('on', !!state[k3]);
        sw.setAttribute('aria-pressed', state[k3] ? 'true' : 'false');
        var txt = sw.parentNode.querySelector('span.small');
        var f = fields.filter(function (x) { return x.key === k3; })[0];
        if (txt && f) txt.textContent = state[k3] ? (f.onText || '已开启') : (f.offText || '已关闭');
        return;
      }

      var rv = e.target.closest('[data-rv]');
      if (rv) {
        var rw = rv.closest('[data-rating]');
        var k4 = rw.getAttribute('data-rating');
        var n = Number(rv.getAttribute('data-rv'));
        state[k4] = (Number(state[k4]) === n) ? 0 : n;
        rw.querySelectorAll('[data-rv]').forEach(function (b) {
          var on = Number(b.getAttribute('data-rv')) <= state[k4];
          b.style.color = on ? 'var(--gold)' : 'var(--text-dim)';
        });
        var lbl = rw.querySelector('span.small');
        if (lbl) lbl.textContent = state[k4] ? state[k4] + ' / 5' : '未评分';
        return;
      }
    });

    // 输入即时同步
    root.addEventListener('input', function (e) {
      var el = e.target;
      if (el.getAttribute && el.getAttribute('data-k')) {
        var f = fields.filter(function (x) { return x.key === el.getAttribute('data-k'); })[0];
        if (f && f.type === 'money') {
          var cur = state[f.currencyKey || 'currency'] || 'CNY';
          state[f.key] = U.toMinor(el.value, cur);
        } else {
          state[el.getAttribute('data-k')] = el.value;
        }
      }
      var custom = el.getAttribute && el.getAttribute('data-k-custom');
      if (custom && el.value.trim()) state[custom] = el.value.trim();
    });

    root.addEventListener('change', function (e) {
      var el = e.target;
      var curFor = el.getAttribute && el.getAttribute('data-cur-for');
      if (curFor) {
        state[curFor] = el.value;
        // 币种变化时重算金额最小单位
        var mf = fields.filter(function (x) { return x.type === 'money' && (x.currencyKey || 'currency') === curFor; })[0];
        if (mf) {
          var inp = root.querySelector('[data-k="' + mf.key + '"]');
          if (inp) state[mf.key] = U.toMinor(inp.value, el.value);
        }
      }
    });
  }

  /* ---------------- 校验 ---------------- */
  function validate(root, fields, state) {
    var ok = true;
    root.querySelectorAll('[data-err]').forEach(function (e) { e.textContent = ''; });
    fields.forEach(function (f) {
      if (f.visible && !f.visible(state)) return;
      if (!f.required) return;
      var v = state[f.key];
      var missing = (v == null || v === '' || (Array.isArray(v) && !v.length) ||
        (f.type === 'money' && !v));
      if (missing) {
        ok = false;
        var box = root.querySelector('[data-err="' + f.key + '"]');
        if (box) box.textContent = '请填写' + (f.label || '此项');
        var fw = root.querySelector('[data-field="' + f.key + '"]');
        if (fw) fw.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
    // 日期先后
    if (state.startDate && state.endDate && state.endDate < state.startDate) {
      ok = false;
      var e2 = root.querySelector('[data-err="endDate"]');
      if (e2) e2.textContent = '结束日期不得早于出发日期';
    }
    return ok;
  }

  /* ---------------- 打开表单 ---------------- */
  /**
   * @param {{title:string, fields:Array, value:object, submitText:string, onSubmit:Function,
   *          onDelete:Function, extraHtml:string, afterRender:Function}} opt
   */
  function open(opt) {
    var fields = opt.fields || [];
    var state = Object.assign({}, opt.value || {});
    // 补齐默认值
    fields.forEach(function (f) {
      if (state[f.key] === undefined) {
        if (f.type === 'multi') state[f.key] = [];
        else if (f.type === 'money') state[f.key] = 0;
        else if (f.default !== undefined) state[f.key] = f.default;
      }
    });

    var body = render(fields, state) + (opt.extraHtml || '');
    var sh = UI.sheet({
      title: opt.title || '编辑',
      body: body,
      footer: opt.onDelete ? [
        { label: '删除', cls: 'danger', icon: 'trash', onClick: function () { opt.onDelete(sh); } },
        { label: opt.submitText || '保存', cls: 'primary', icon: 'check', onClick: submit }
      ] : [
        { label: '取消', cls: 'ghost', onClick: function () { sh.close(); } },
        { label: opt.submitText || '保存', cls: 'primary', icon: 'check', onClick: submit }
      ]
    });

    bind(sh.body, fields, state);

    function submit() {
      if (!validate(sh.body, fields, state)) {
        UI.toast('请检查标红的必填项', 'warn');
        return;
      }
      var out = {};
      Object.keys(state).forEach(function (k) { out[k] = state[k]; });
      // tags 转数组
      fields.forEach(function (f) {
        if (f.type === 'tags' && typeof out[f.key] === 'string') {
          out[f.key] = out[f.key].split(/[,，、]/).map(function (s) { return s.trim(); })
            .filter(Boolean);
        }
      });
      var files = {};
      sh.body.querySelectorAll('[data-file]').forEach(function (inp) {
        if (inp.files && inp.files.length) files[inp.getAttribute('data-file')] = inp.files;
      });
      if (opt.onSubmit) {
        var r = opt.onSubmit(out, files, sh);
        if (r && r.then) {
          var btn = sh.root.querySelector('.sheet-foot .btn:last-child');
          if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
          r.then(function () {
            sh.close();
          }).catch(function (e) {
            if (btn) { btn.disabled = false; btn.innerHTML = STJ.icon('check', 16) + '<span>重试保存</span>'; }
            UI.toast('保存失败：' + (e && e.message ? e.message : '未知原因'), 'err', 5000);
          });
        } else {
          sh.close();
        }
      } else {
        sh.close();
      }
    }

    if (opt.afterRender) opt.afterRender(sh.body, state, sh);
    return sh;
  }

  STJ.form = { open: open, render: render, bind: bind, validate: validate, fieldHtml: fieldHtml };
})(window);
