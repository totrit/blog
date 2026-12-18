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

Jekyll::Hooks.register %i[posts notes], :post_convert do |entry|
  entry.content = JournalCode.lines(entry.content)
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
