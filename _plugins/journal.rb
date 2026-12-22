require 'cgi'

module JournalDiagrams
  IMAGE = %r{^!\[([^\]]*)\]\((/assets/journal/diagrams/[\w.-]+\.svg)\)[ \t]*$}

  # Inline diagram SVGs so they follow the page's fonts, colours and theme.
  # An optional sibling `name.narrow.svg` replaces the diagram on phones.
  def self.prepare(site, markdown)
    markdown.gsub(IMAGE) do
      label, path = Regexp.last_match.captures
      svgs = { 'wide' => path, 'narrow' => path.sub(/\.svg\z/, '.narrow.svg') }.filter_map do |layout, file|
        file = site.in_source_dir(file)
        File.read(file).strip.sub('<svg ', "<svg class=\"#{layout}\" aria-hidden=\"true\" ") if File.file?(file)
      end
      "<figure class=\"diagram\" role=\"img\" aria-label=\"#{CGI.escapeHTML(label)}\">#{svgs.join}</figure>"
    end
  end
end

module JournalCode
  BLOCK = %r{(<pre class="highlight"><code>)(.*?)(</code></pre>)}m

  # Put each code line in its own element so wrapped lines can hang under their own indentation.
  def self.lines(html)
    html.gsub(BLOCK) do
      open, code, close = Regexp.last_match.captures
      lines = code.chomp.split("\n", -1).map do |line|
        indent = CGI.unescapeHTML(line.gsub(/<[^>]*>/, ''))[/\A */].length
        %(<span class="line" style="--indent: #{indent}">#{line.empty? ? ' ' : line}</span>)
      end
      open + lines.join + close
    end
  end
end

module JournalPhotos
  RUN = %r{(?:<p>(?:\s*<img [^>]*>\s*)+</p>\s*)+}

  # Gather a note's photos into one gallery of thumbnails, each linking to the full image.
  def self.gallery(site, html)
    html.gsub(RUN) do |run|
      photos = run.scan(/<img [^>]*>/).map do |image|
        src = image[/\ssrc="([^"]*)"/, 1]
        alt = image[/\salt="([^"]*)"/, 1]
        size = dimensions(site, src)
        size = size ? %( width="#{size[0]}" height="#{size[1]}") : ''
        %(<a class="photo" href="#{src}"><img src="#{src}" alt="#{alt}"#{size} loading="lazy" decoding="async"></a>)
      end
      %(<div class="photos" data-count="#{photos.size}">#{photos.join}</div>\n)
    end
  end

  # Read the pixel size from a JPEG or PNG header so thumbnails keep their shape while loading.
  def self.dimensions(site, src)
    path = site.in_source_dir(src.to_s)
    return unless src.to_s.start_with?('/') && File.file?(path)

    File.open(path, 'rb') do |file|
      header = file.read(24).to_s
      return header[16, 8].unpack('NN') if header.start_with?("\x89PNG".b)
      return unless header.start_with?("\xFF\xD8".b)

      file.seek(2)
      while (marker, length = file.read(4)&.unpack('nn')) && marker.to_i >> 8 == 0xFF
        if (0xFFC0..0xFFCF).cover?(marker) && ![0xFFC4, 0xFFC8, 0xFFCC].include?(marker)
          height, width = file.read(5).unpack('xnn')
          return [width, height]
        end
        file.seek(length - 2, IO::SEEK_CUR)
      end
    end
    nil
  end
end

Jekyll::Hooks.register %i[posts notes], :post_convert do |entry|
  entry.content = JournalCode.lines(entry.content)
  entry.content = JournalPhotos.gallery(entry.site, entry.content) if entry.collection.label == 'notes'
end

Jekyll::Hooks.register :site, :post_read do |site|
  site.collections.fetch('notes').docs.select!(&:write?)
  site.config['journal']['waline_url'] = ENV['WALINE_URL'] if ENV.key?('WALINE_URL')

  entries = site.posts.docs + site.collections.fetch('notes').docs
  entries.each { |entry| entry.content = JournalDiagrams.prepare(site, entry.content) }

  markdown = site.find_converter_instance(Jekyll::Converters::Markdown)
  site.collections.fetch('translations').docs.each do |translation|
    post = site.posts.docs.find { |entry| entry.data['slug'] == translation.data['slug'] }
    unless post
      Jekyll.logger.warn 'Kiwi Hops:', "No essay matches #{translation.relative_path}"
      next
    end
    content = JournalCode.lines(markdown.convert(JournalDiagrams.prepare(site, translation.content)))
    post.data['translation'] = translation.data.merge('content' => content)
  end
end

module JournalFilters
  def journal_text(content)
    normalize_whitespace(CGI.unescapeHTML(strip_html(content)))
  end

  def journal_title(entry)
    return entry['title'] unless entry['collection'] == 'notes'

    text = entry['share_title'] || entry['description']
    return truncate(text, 60, '…') if text

    opening = journal_text(entry['content'])
    return opening if opening.length <= 60

    sentence = opening[0, 60].match(/\A.{12,59}(?:[。！？]|[.!?](?=\s))/)
    sentence ? sentence[0] : truncate(opening, 60, '…')
  end
end

Liquid::Template.register_filter(JournalFilters)
