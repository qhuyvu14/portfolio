/**
 * Cloudinary video auto-resize
 * ----------------------------------------------------------------------------
 * Tự động thu nhỏ mọi video Cloudinary trên trang theo kích thước hiển thị,
 * GIỮ NGUYÊN tỷ lệ gốc (c_limit: chỉ thu nhỏ để nằm trong khung, không crop,
 * không phóng to video nhỏ hơn khung).
 *
 * Cách dùng: nhúng file này cuối <body> (hoặc import), không cần sửa HTML.
 *   <script src="cloudinary-video-resize.js" defer></script>
 *
 * Tác dụng lên:
 *   - <video src="…res.cloudinary.com/…/video/upload/…">
 *   - <video><source src="…"></video>
 *   - thuộc tính poster="…" (nếu poster cũng là URL Cloudinary)
 *   - video được chèn sau bằng JavaScript (CMS) — nhờ MutationObserver
 */
(function () {
  'use strict';

  var CONFIG = {
    // Các "bậc" chiều rộng cho phép. Dùng bậc cố định để Cloudinary chỉ phải
    // tạo vài phiên bản cho mỗi video (mỗi kích thước mới = 1 lần transcode,
    // tốn transformation credit). Đừng thêm quá nhiều bậc.
    widths: [480, 720, 1080],
    // Chiều cao tối đa tương ứng; c_limit sẽ giữ đúng tỷ lệ trong khung w×h.
    // Để video dọc (4:5, 9:16) cũng không vượt quá mức này.
    maxHeightFactor: 1.25, // h = w * 1.25  (vd. 1080 → 1350, vừa 4:5)
    // Chất lượng / codec tự động. Xuất ra .mp4 để mọi trình duyệt đều phát được.
    videoTransform: 'q_auto,vc_auto',
    outputExt: 'mp4',
    // Poster (ảnh bìa) lấy frame đầu, cùng kích thước.
    posterTransform: 'q_auto,f_jpg',
    // Đánh dấu để không xử lý lại.
    marker: 'data-cld-resized'
  };

  var CLD_VIDEO = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(.+)$/;

  /** Chọn bậc chiều rộng nhỏ nhất ≥ kích thước hiển thị thực (tính cả retina). */
  function pickWidth(el) {
    var cssWidth = el.getBoundingClientRect().width || el.clientWidth || 0;
    // Chưa hiển thị (display:none, chưa layout) → dùng bậc giữa cho an toàn.
    if (!cssWidth) return CONFIG.widths[Math.floor(CONFIG.widths.length / 2)];
    var dpr = Math.min(window.devicePixelRatio || 1, 2); // trên 2x không đáng tiền
    var needed = cssWidth * dpr;
    for (var i = 0; i < CONFIG.widths.length; i++) {
      if (CONFIG.widths[i] >= needed) return CONFIG.widths[i];
    }
    return CONFIG.widths[CONFIG.widths.length - 1];
  }

  /**
   * Chèn transformation resize vào URL Cloudinary.
   * Giữ nguyên mọi transformation sẵn có (thêm phía trước, dạng chained).
   */
  function buildUrl(url, width, kind) {
    var m = CLD_VIDEO.exec(url);
    if (!m) return null;                       // không phải video Cloudinary
    if (m[2].indexOf('c_limit,w_') !== -1) return null; // đã được resize rồi
    var height = Math.round(width * CONFIG.maxHeightFactor);
    var resize = 'c_limit,w_' + width + ',h_' + height;
    var rest = m[2];

    if (kind === 'poster') {
      var t = resize + ',' + CONFIG.posterTransform;
      if (!/(^|[\/,])so_/.test(rest)) t = 'so_0,' + t; // frame đầu nếu chưa chỉ định
      return m[1] + t + '/' + rest.replace(/\.[a-z0-9]+$/i, '.jpg');
    }

    var out = m[1] + resize + ',' + CONFIG.videoTransform + '/' + rest;
    // Đổi đuôi (.mov, .webm…) thành .mp4 để phát được trên mọi trình duyệt.
    return out.replace(/\.[a-z0-9]+(\?.*)?$/i, '.' + CONFIG.outputExt + '$1');
  }

  function processVideo(video) {
    var width = pickWidth(video);
    var changed = false;

    var src = video.getAttribute('src');
    var newSrc = src && buildUrl(src, width, 'video');
    if (newSrc) { video.setAttribute('src', newSrc); changed = true; }

    var sources = video.querySelectorAll('source[src]');
    for (var i = 0; i < sources.length; i++) {
      var s = sources[i];
      var u = buildUrl(s.getAttribute('src'), width, 'video');
      if (u) {
        s.setAttribute('src', u);
        s.setAttribute('type', 'video/mp4');
        changed = true;
      }
    }

    var poster = video.getAttribute('poster');
    var newPoster = poster && buildUrl(poster, width, 'poster');
    if (newPoster) video.setAttribute('poster', newPoster);

    video.setAttribute(CONFIG.marker, width);
    // Đổi <source> sau khi video đã khởi tạo thì phải gọi load() để áp dụng.
    if (changed && sources.length && !newSrc) video.load();
  }

  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.tagName === 'VIDEO') processVideo(root);
    var vids = root.querySelectorAll('video');
    for (var i = 0; i < vids.length; i++) processVideo(vids[i]);
  }

  function init() {
    scan(document);
    // Bắt cả video do CMS/JS chèn vào sau, và video bị đổi src bằng JS
    // (vd. lightbox: vid.src = url). URL đã resize sẽ bị bỏ qua nên không lặp.
    new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var mu = mutations[i];
        if (mu.type === 'attributes') {
          var t = mu.target;
          if (t.tagName === 'VIDEO') processVideo(t);
          else if (t.tagName === 'SOURCE' && t.parentNode && t.parentNode.tagName === 'VIDEO') processVideo(t.parentNode);
          continue;
        }
        var added = mu.addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].nodeType === 1) scan(added[j]);
        }
      }
    }).observe(document.documentElement, {
      childList: true, subtree: true,
      attributes: true, attributeFilter: ['src', 'poster']
    });
  }

  // Cho phép dùng thủ công khi tự build URL trong JS:
  //   const url = window.cldVideoUrl(originalUrl, 720);
  window.cldVideoUrl = function (url, width) {
    return buildUrl(url, width || 720, 'video') || url;
  };
  window.cldPosterUrl = function (url, width) {
    return buildUrl(url, width || 720, 'poster') || url;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
