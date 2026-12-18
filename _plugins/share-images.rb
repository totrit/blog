require 'base64'
require 'digest'
require 'tmpdir'

module JournalShareImages
  SIZES = { 'card' => [1200, 630], 'poster' => [1080, 1350] }.freeze
  DIRECTORY = 'assets/journal/share'.freeze

  def self.browser
    return ENV['CHROME_BIN'] if ENV.key?('CHROME_BIN')

    paths = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    ENV.fetch('PATH', '').split(File::PATH_SEPARATOR).each do |dir|
      %w[google-chrome chromium chromium-browser].each { |name| paths << File.join(dir, name) }
    end
    paths.find { |path| File.executable?(path) }
  end

  def self.svg_data(contents)
    'data:image/svg+xml;base64,' + Base64.strict_encode64(contents)
  end

  def self.svg(site, path)
    svg_data(File.binread(site.in_source_dir(path)))
  end

  def self.public_url(entry)
    site = entry.site
    cname = site.in_source_dir('CNAME')
    origin = File.file?(cname) ? "https://#{File.read(cname).strip}" : site.config['url']
    Addressable::URI.parse(File.join(origin, site.config['baseurl'], entry.url)).normalize.to_s
  end

  def self.render(browser, html, target, width, height)
    Dir.mktmpdir('kiwi-share') do |dir|
      input = File.join(dir, 'share.html')
      output = File.join(dir, 'share.png')
      File.write(input, html)
      success = system(browser, '--headless', '--no-first-run', '--disable-background-networking',
                       "--user-data-dir=#{dir}/profile", '--hide-scrollbars', '--force-device-scale-factor=1',
                       "--window-size=#{width},#{height}", "--screenshot=#{output}", "file://#{input}",
                       out: File::NULL, err: File::NULL)
      return false unless success && File.file?(output) && File.binread(output, 8, 16) == [width, height].pack('NN')

      FileUtils.mkdir_p(File.dirname(target))
      FileUtils.mv(output, target)
    end
    true
  end

  # A translation gets its own poster, in its language and linking to its version of the page.
  def self.generate(entry, browser, translation = nil)
    require 'rqrcode'

    site = entry.site
    page = translation ? entry.to_liquid.to_h.merge(translation.slice('title', 'lang', 'description', 'content')) : entry.to_liquid
    store = translation || entry.data
    url = store.fetch('share_url')
    qr = RQRCode::QRCode.new(url, level: :m)
    sketch = site.config['journal']['sketches']&.[](entry.data['slug']) if entry.collection.label == 'posts'
    template = Liquid::Template.parse(File.read(site.in_source_dir('_includes/share.html')))
    values = {
      'page' => page, 'site' => site.config,
      'domain' => URI(url).host,
      'qr' => svg_data(qr.as_svg(module_size: 5, offset: 20, use_path: true, fill: 'fff', color: '232927')),
      'styles' => File.read(site.in_source_dir('assets/journal/journal.css')),
      'logo' => svg(site, 'assets/img/favicons/favicon.svg'),
      'harbour' => svg(site, 'assets/journal/harbour.svg'),
      'sketch' => sketch && svg(site, "assets/journal/#{sketch}")
    }
    cache = site.in_cache_dir('kiwi-hops')
    SIZES.each do |kind, size|
      next if kind == 'card' && (entry.data['image'] || translation)

      html = template.render!(values.merge('format' => kind), registers: { site: site })
      digest = Digest::SHA256.hexdigest([entry.url, *size, html].join("\0"))
      name = "#{kind}-#{digest[0, 16]}.png"
      target = File.join(cache, DIRECTORY, name)
      unless File.file?(target) || render(browser, html, target, *size)
        Jekyll.logger.warn 'Kiwi Hops:', "Could not render #{kind} for #{entry.url}"
        next
      end

      site.static_files << Jekyll::StaticFile.new(site, cache, DIRECTORY, name)
      store["share_#{kind}"] = "/#{DIRECTORY}/#{name}"
    end
  end
end

Jekyll::Hooks.register :documents, :post_convert do |entry|
  next unless %w[posts notes].include?(entry.collection.label) && entry.write?

  entry.data['share_url'] = JournalShareImages.public_url(entry)
  translation = entry.data['translation']
  translation['share_url'] = "#{entry.data['share_url']}?lang=#{translation['lang']}" if translation
  browser = JournalShareImages.browser
  if File.executable?(browser.to_s)
    JournalShareImages.generate(entry, browser)
    JournalShareImages.generate(entry, browser, translation) if translation
  else
    Jekyll.logger.warn 'Kiwi Hops:', "Chrome not found; skipping artwork for #{entry.url}"
  end
end
